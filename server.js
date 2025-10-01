const express = require('express');
require('dotenv').config();
const rateLimit = require('express-rate-limit');
const path = require('path');

const bcrypt = require('bcrypt'); // For password hashing
const session = require('express-session'); // For session management
const pool = require('./db'); // For database connection
const { logEvent } = require('./utils/auditLogger'); // For audit logging

const app = express();
app.set('trust proxy', 1); // Enable trust proxy
const port = process.env.PORT || 3000;

// In-memory store for anonymous usage tracking
const anonymousUsage = new Map();
const ANONYMOUS_USAGE_LIMIT = 5;

// Middleware
app.use(express.json());
app.use(express.static(path.join(__dirname)));

// Session Middleware
app.use(session({
    secret: process.env.SESSION_SECRET, // Use environment variable for secret
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 1000 * 60 * 60 * 24 } // 24 hours
}));

// Rate Limiter: 20 requests per minute per IP
const apiLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    max: (req, res) => {
        // If user is authenticated, allow a very high limit (effectively unlimited)
        if (req.session.userId) {
            return 10000; // A very high number
        }
        // Otherwise, apply the standard limit
        return 5;
    },
    message: { error: 'Too many requests, please try again later or create an account.' },
    standardHeaders: true,
    legacyHeaders: false,
});

// --- Tax Calculation Logic (Moved from script.js) ---

const taxBrackets = {
    '2026': [
        { min: 0, max: 237100, rate: 0.18, base: 0 },
        { min: 237101, max: 370500, rate: 0.26, base: 42678 },
        { min: 370501, max: 512800, rate: 0.31, base: 77362 },
        { min: 512801, max: 673000, rate: 0.36, base: 121475 },
        { min: 673001, max: 857900, rate: 0.39, base: 179147 },
        { min: 857901, max: 1817000, rate: 0.41, base: 251258 },
        { min: 1817001, max: Infinity, rate: 0.45, base: 644489 }
    ],
    '2025': [
        { min: 0, max: 237100, rate: 0.18, base: 0 },
        { min: 237101, max: 370500, rate: 0.26, base: 42678 },
        { min: 370501, max: 512800, rate: 0.31, base: 77362 },
        { min: 512801, max: 673000, rate: 0.36, base: 121475 },
        { min: 673001, max: 857900, rate: 0.39, base: 179147 },
        { min: 857901, max: 1817000, rate: 0.41, base: 251258 },
        { min: 1817001, max: Infinity, rate: 0.45, base: 644489 }
    ],
    '2024': [
        { min: 0, max: 237100, rate: 0.18, base: 0 },
        { min: 237101, max: 370500, rate: 0.26, base: 42678 },
        { min: 370501, max: 512800, rate: 0.31, base: 77362 },
        { min: 512801, max: 673000, rate: 0.36, base: 121475 },
        { min: 673001, max: 857900, rate: 0.39, base: 179147 },
        { min: 857901, max: 1817000, rate: 0.41, base: 251258 },
        { min: 1817001, max: Infinity, rate: 0.45, base: 644489 }
    ]
};

const taxRebates = {
    '2026': { 'under65': 17235, '65to75': 17235 + 9444, 'over75': 17235 + 9444 + 3145 },
    '2025': { 'under65': 17235, '65to75': 17235 + 9444, 'over75': 17235 + 9444 + 3145 },
    '2024': { 'under65': 17235, '65to75': 17235 + 9444, 'over75': 17235 + 9444 + 3145 }
};

const uifCeiling = { '2026': 17712, '2025': 17712, '2024': 17712 };
const uifRate = 0.01;
const travelAllowanceTaxableRate = 0.8;

function calculatePaye(annualTaxableIncome, taxYear, age) {
    const brackets = taxBrackets[taxYear];
    let tax = 0;
    for (const bracket of brackets) {
        if (annualTaxableIncome >= bracket.min && annualTaxableIncome <= bracket.max) {
            tax = bracket.base + bracket.rate * (annualTaxableIncome - bracket.min + 1);
            break;
        }
    }
    const rebate = taxRebates[taxYear][age];
    tax = Math.max(0, tax - rebate);
    return tax;
}

function calculateUif(periodGross, taxYear) {
    const ceiling = uifCeiling[taxYear];
    const uifBase = Math.min(periodGross, ceiling);
    return uifBase * uifRate;
}

function convertToAnnual(amount, period) {
    switch (period) {
        case 'weekly': return amount * 52;
        case 'biweekly': return amount * 26;
        case 'monthly': return amount * 12;
        case 'yearly': return amount;
        default: return amount * 12;
    }
}

function convertFromAnnual(amount, period) {
    switch (period) {
        case 'weekly': return amount / 52;
        case 'biweekly': return amount / 26;
        case 'monthly': return amount / 12;
        case 'yearly': return amount;
        default: return amount / 12;
    }
}

function calculateForward(basicSalary, travelAllowance, taxYear, salaryPeriod, age) {
    const periodGross = basicSalary + travelAllowance;
    const annualBasic = convertToAnnual(basicSalary, salaryPeriod);
    const annualTravel = convertToAnnual(travelAllowance, salaryPeriod);
    const taxableTravel = annualTravel * travelAllowanceTaxableRate;
    const annualTaxableIncome = annualBasic + taxableTravel;
    const annualPaye = calculatePaye(annualTaxableIncome, taxYear, age);
    const periodUif = calculateUif(periodGross, taxYear);
    const periodPaye = convertFromAnnual(annualPaye, salaryPeriod);
    const periodNet = periodGross - periodPaye - periodUif;
    return { basic: basicSalary, travel: travelAllowance, gross: periodGross, paye: periodPaye, uif: periodUif, net: periodNet, annualTaxableIncome };
}

function binarySearchGrossSalary(netSalary, travelAllowance, taxYear, salaryPeriod, age) {
    let lowerBound = Math.max(0, netSalary - travelAllowance);
    let upperBound = (netSalary - travelAllowance) * 2.5;
    const maxIterations = 50;
    const tolerance = 0.1;

    for (let i = 0; i < maxIterations; i++) {
        const midPoint = (lowerBound + upperBound) / 2;
        const periodBasic = midPoint;
        const result = calculateForward(periodBasic, travelAllowance, taxYear, salaryPeriod, age);
        const calculatedNet = result.net;

        if (Math.abs(calculatedNet - netSalary) < tolerance) {
            return { success: true, ...result };
        }

        if (calculatedNet < netSalary) {
            lowerBound = midPoint;
        } else {
            upperBound = midPoint;
        }
        if (upperBound - lowerBound < tolerance) {
             return { success: true, ...result };
        }
    }
    return { success: false };
}


const { createPayFastForm, verifyItn } = require('./payfastUtils');

// --- API Endpoint ---

app.post('/api/generate-payment-form', (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'You must be logged in to make a purchase.' });
    }

    const { amount, itemName } = req.body;
    const paymentData = {
        amount,
        item_name: itemName,
        custom_str1: req.session.userId,
    };

    const form = createPayFastForm(
        paymentData,
        process.env.PAYFAST_MERCHANT_ID,
        process.env.PAYFAST_MERCHANT_KEY,
        `${process.env.YOUR_DOMAIN}/success.html`,
        `${process.env.YOUR_DOMAIN}/cancel.html`,
        `${process.env.YOUR_DOMAIN}/api/payfast-itn`,
        process.env.PAYFAST_PASSPHRASE
    );
    res.send(form);
});

app.post('/api/payfast-itn', async (req, res) => {
    try {
        const isValid = await verifyItn(
            req.body,
            process.env.PAYFAST_MERCHANT_ID,
            process.env.PAYFAST_MERCHANT_KEY,
            process.env.PAYFAST_PASSPHRASE
        );

        if (!isValid) {
            console.error('ITN Error: Invalid signature.');
            return res.status(400).send('Error');
        }

        const { item_name, custom_str1 } = req.body;
        const username = custom_str1;

        if (!username) {
            console.error('ITN Error: No username provided.');
            return res.status(400).send('Error');
        }

        const result = await pool.query('SELECT * FROM users WHERE username = $1', [username]);
        const user = result.rows[0];

        if (!user) {
            console.error('ITN Error: User not found.');
            return res.status(404).send('Error');
        }

        let plan = user.plan;
        let subscriptionEndDate = user.subscription_end_date;
        let credits = user.credits;

        // Update user's plan based on item_name
        if (item_name.includes('Solo Professional')) {
            plan = 'solo';
            const currentEndDate = subscriptionEndDate ? new Date(subscriptionEndDate) : new Date();
            if (item_name.includes('month')) {
                currentEndDate.setMonth(currentEndDate.getMonth() + 1);
            } else if (item_name.includes('year')) {
                currentEndDate.setFullYear(currentEndDate.getFullYear() + 1);
            }
            subscriptionEndDate = currentEndDate.toISOString();
        } else if (item_name.includes('Firm')) {
            plan = 'firm';
            const currentEndDate = subscriptionEndDate ? new Date(subscriptionEndDate) : new Date();
            if (item_name.includes('month')) {
                currentEndDate.setMonth(currentEndDate.getMonth() + 1);
            } else if (item_name.includes('year')) {
                currentEndDate.setFullYear(currentEndDate.getFullYear() + 1);
            }
            subscriptionEndDate = currentEndDate.toISOString();
        } else if (item_name.includes('Credits')) {
            const creditsPurchased = parseInt(item_name.split(' ')[0]);
            credits += creditsPurchased;
        } else if (item_name.includes('Lifetime')) {
            plan = 'lifetime';
            subscriptionEndDate = '9999-12-31T23:59:59.999Z'; // A far-future date
        }

        await pool.query(
            'UPDATE users SET plan = $1, subscription_end_date = $2, credits = $3 WHERE username = $4',
            [plan, subscriptionEndDate, credits, username]
        );

        await logEvent(username, 'PLAN_UPDATED', { item_name, new_plan: plan, new_credits: credits, ip: req.ip });

        res.status(200).send('OK');
    } catch (error) {
        console.error('ITN Error:', error.message);
        await logEvent(username, 'PLAN_UPDATE_FAILURE', { item_name, reason: error.message, ip: req.ip });
        res.status(500).send('Error');
    }
});

async function checkAccess(req, res, next) {
    if (req.body.calculationType !== 'backward') {
        return next();
    }

    if (!req.session.userId) {
        const ip = req.ip;
        const usage = anonymousUsage.get(ip) || 0;

        if (usage >= ANONYMOUS_USAGE_LIMIT) {
            return res.status(429).json({ error: 'You have reached your limit of 5 free backward calculations. Please register to continue.' });
        }

        anonymousUsage.set(ip, usage + 1);
        return next();
    }

    try {
        const result = await pool.query('SELECT * FROM users WHERE username = $1', [req.session.userId]);
        const user = result.rows[0];

        if (!user) {
            return res.status(401).json({ error: 'Invalid user.' });
        }

        // Determine which user's credits to check/deduct
        let targetUser = user;
        if (user.parent_user) {
            const parentResult = await pool.query('SELECT * FROM users WHERE username = $1', [user.parent_user]);
            const parentUser = parentResult.rows[0];
            if (!parentUser) {
                return res.status(401).json({ error: 'Invalid parent user.' });
            }
            targetUser = parentUser;
        }

        if (targetUser.plan === 'freemium' && targetUser.credits <= 0) {
            return res.status(403).json({ error: 'You have no credits. Please purchase a plan or credits to perform a backward calculation.' });
        }

        if (targetUser.plan === 'solo' || targetUser.plan === 'firm' || targetUser.plan === 'lifetime') {
            if (targetUser.subscription_end_date && new Date(targetUser.subscription_end_date) > new Date()) {
                return next();
            }
        }

        if (targetUser.credits > 0) {
            await pool.query('UPDATE users SET credits = credits - 1 WHERE username = $1', [targetUser.username]);
            await logEvent(req.session.userId, 'CALCULATION_USED', { type: 'backward', targetUser: targetUser.username, ip: req.ip });
            return next();
        }

        return res.status(403).json({ error: 'Your subscription has expired or you have no credits. Please purchase a plan or credits to perform a backward calculation.' });

    } catch (error) {
        console.error('Error in checkAccess middleware:', error);
        return res.status(500).json({ error: 'Internal server error.' });
    }
}

app.post('/api/calculate', checkAccess, (req, res) => {
    const {
        calculationType,
        taxYear,
        salaryPeriod,
        age,
        basicSalary,
        travelAllowance,
        netSalary
    } = req.body;

    // Server-side validation for common inputs
    const validTaxYears = ['2026', '2025', '2024'];
    const validSalaryPeriods = ['monthly', 'weekly', 'biweekly', 'yearly'];
    const validAges = ['under65', '65to75', 'over75'];

    if (!validTaxYears.includes(taxYear)) {
        return res.status(400).json({ error: 'Invalid tax year provided.' });
    }
    if (!validSalaryPeriods.includes(salaryPeriod)) {
        return res.status(400).json({ error: 'Invalid salary period provided.' });
    }
    if (!validAges.includes(age)) {
        return res.status(400).json({ error: 'Invalid age category provided.' });
    }

    if (calculationType === 'forward') {
        if (isNaN(basicSalary) || basicSalary <= 0) {
            return res.status(400).json({ error: 'Invalid basic salary' });
        }
        const result = calculateForward(basicSalary, travelAllowance || 0, taxYear, salaryPeriod, age);
        res.json(result);

    } else if (calculationType === 'backward') {
        if (isNaN(netSalary) || netSalary <= 0) {
            return res.status(400).json({ error: 'Invalid net salary' });
        }

        const result = binarySearchGrossSalary(netSalary, travelAllowance || 0, taxYear, salaryPeriod, age);
        
        if (result.success) {
            res.json(result);
        } else {
            res.status(500).json({ error: 'Could not calculate gross salary accurately.' });
        }
    } else {
        res.status(400).json({ error: 'Invalid calculation type' });
    }
});

app.post('/api/signup', async (req, res) => {
    const { username, password } = req.body;

    if (!username || !password) {
        return res.status(400).json({ error: 'Username and password are required.' });
    }

    // Basic validation for username (email format) and password strength
    const emailRegex = /^[^\s@]+@^[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(username)) {
        return res.status(400).json({ error: 'Invalid username format. Please use a valid email address.' });
    }

    if (password.length < 8) {
        return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    }
    // Add more password complexity rules if desired (e.g., regex for uppercase, lowercase, number, special char)

    try {
        // Check for duplicate username
        const userExists = await pool.query('SELECT * FROM users WHERE username = $1', [username]);
        if (userExists.rows.length > 0) {
            return res.status(409).json({ error: 'Username already exists.' });
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10); // 10 salt rounds

        // Insert new user into the database
        const newUser = await pool.query(
            'INSERT INTO users (username, password) VALUES ($1, $2) RETURNING *'
            , [username, hashedPassword]);

        await logEvent(username, 'ACCOUNT_CREATED', { ip: req.ip });

        res.status(201).json({ message: 'Account created successfully!' });

    } catch (error) {
        console.error('Signup error:', error);
        res.status(500).json({ error: 'Internal server error during signup.' });
    }
});

app.post('/api/login', async (req, res) => {
    const { username, password } = req.body;

    if (!username || !password) {
        return res.status(400).json({ error: 'Username and password are required.' });
    }

    try {
        // Find user
        const result = await pool.query('SELECT * FROM users WHERE username = $1', [username]);
        const user = result.rows[0];

        if (!user) {
            await logEvent(username, 'LOGIN_FAILURE', { reason: 'User not found', ip: req.ip });
            return res.status(401).json({ error: 'Invalid username or password.' });
        }

        // Compare password
        const passwordMatch = await bcrypt.compare(password, user.password);
        if (!passwordMatch) {
            await logEvent(username, 'LOGIN_FAILURE', { reason: 'Incorrect password', ip: req.ip });
            return res.status(401).json({ error: 'Invalid username or password.' });
        }

        // Set session
        req.session.userId = user.username;
        await logEvent(user.username, 'LOGIN_SUCCESS', { ip: req.ip });
        res.status(200).json({ message: 'Login successful!', credits: user.credits });

    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ error: 'Internal server error during login.' });
    }
});

app.get('/api/usage', (req, res) => {
    if (req.session.userId) {
        // For now, logged-in users have unlimited calculations
        res.json({ remaining: 10000 }); // A large number to represent unlimited
    } else {
        const ip = req.ip;
        const usage = anonymousUsage.get(ip) || 0;
        res.json({ remaining: ANONYMOUS_USAGE_LIMIT - usage });
    }
});

app.get('/api/user-status', async (req, res) => {
    if (!req.session.userId) {
        return res.json({ loggedIn: false });
    }

    try {
        const result = await pool.query('SELECT * FROM users WHERE username = $1', [req.session.userId]);
        const user = result.rows[0];

        if (!user) {
            return res.json({ loggedIn: false });
        }

        res.json({
            loggedIn: true,
            username: user.username,
            plan: user.plan,
            credits: user.credits,
            subscriptionEndDate: user.subscription_end_date
        });
    } catch (error) {
        console.error('Error getting user status:', error);
        res.status(500).json({ error: 'Internal server error.' });
    }
});

app.post('/api/logout', (req, res) => {
    req.session.destroy(err => {
        if (err) {
            return res.status(500).json({ error: 'Could not log out, please try again.' });
        }
        res.status(200).json({ message: 'Logged out successfully' });
    });
});

app.get('/account', (req, res) => {
    res.sendFile(path.join(__dirname, 'account.html'));
});

app.get('/api/user', async (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Not authenticated' });
    }

    try {
        const result = await pool.query('SELECT * FROM users WHERE username = $1', [req.session.userId]);
        const user = result.rows[0];

        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        res.json({
            username: user.username,
            credits: user.credits,
            plan: user.plan
        });
    } catch (error) {
        console.error('Error fetching user data:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

app.get('/api/account/users', async (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Not authenticated' });
    }

    try {
        const result = await pool.query('SELECT sub_users FROM users WHERE username = $1', [req.session.userId]);
        const user = result.rows[0];

        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        res.json(user.sub_users || []);
    } catch (error) {
        console.error('Error fetching sub-users:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

app.post('/api/account/users', async (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Not authenticated' });
    }

    const { email, allocatedCredits } = req.body;

    try {
        const result = await pool.query('SELECT * FROM users WHERE username = $1', [req.session.userId]);
        const user = result.rows[0];

        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        if (user.credits < allocatedCredits) {
            return res.status(400).json({ error: 'Not enough credits' });
        }

        // Generate a temporary password for the sub-user
        const tempPassword = Math.random().toString(36).substring(2, 15);
        const hashedPassword = await bcrypt.hash(tempPassword, 10);

        // Create a new user entry for the sub-user
        const newSubUser = {
            username: email, // Using email as username for sub-users
            password: hashedPassword, // Store hashed password
            plan: 'sub_user', // A new plan type for sub-users
            credits: allocatedCredits,
            parent_user: user.username // Link to the superuser
        };

        // Add the new sub-user to the main users array
        await pool.query(
            'INSERT INTO users (username, password, plan, credits, parent_user) VALUES ($1, $2, $3, $4, $5)',
            [newSubUser.username, newSubUser.password, newSubUser.plan, newSubUser.credits, newSubUser.parent_user]
        );

        // Deduct credits from superuser and add sub-user to the superuser's sub_users array
        const subUsers = user.sub_users || [];
        subUsers.push({ id: Date.now(), email, credits: allocatedCredits });

        await pool.query(
            'UPDATE users SET credits = credits - $1, sub_users = $2 WHERE username = $3',
            [allocatedCredits, JSON.stringify(subUsers), user.username]
        );

        await logEvent(user.username, 'SUB_USER_CREATED', { sub_user_email: email, allocated_credits: allocatedCredits, ip: req.ip });

        res.status(201).json({ newSubUser: { ...newSubUser, password: tempPassword } });
    } catch (error) {
        console.error('Error creating sub-user:', error);
        await logEvent(req.session.userId, 'SUB_USER_CREATION_FAILURE', { sub_user_email: email, reason: error.message, ip: req.ip });
        res.status(500).json({ error: 'Internal server error' });
    }
});

app.delete('/api/account/users/:id', async (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Not authenticated' });
    }

    const { id } = req.params;

    try {
        const result = await pool.query('SELECT * FROM users WHERE username = $1', [req.session.userId]);
        const superUser = result.rows[0];

        if (!superUser) {
            return res.status(404).json({ error: 'User not found' });
        }

        const subUsers = superUser.sub_users || [];
        const subUserToRemoveRef = subUsers.find(u => u.id === parseInt(id));

        if (!subUserToRemoveRef) {
            return res.status(404).json({ error: `Sub-user not found in parent's list` });
        }

        const subUserResult = await pool.query('SELECT * FROM users WHERE username = $1 AND parent_user = $2', [subUserToRemoveRef.email, superUser.username]);
        const subUserMain = subUserResult.rows[0];

        if (!subUserMain) {
            return res.status(404).json({ error: 'Sub-user not found in main user list' });
        }

        // Add remaining credits back to superuser
        const updatedCredits = superUser.credits + subUserMain.credits;

        // Remove sub-user from superuser's sub_users array
        const updatedSubUsers = subUsers.filter(u => u.id !== parseInt(id));

        // Update superuser
        await pool.query(
            'UPDATE users SET credits = $1, sub_users = $2 WHERE username = $3',
            [updatedCredits, JSON.stringify(updatedSubUsers), superUser.username]
        );

        // Remove sub-user from the main users array
        await pool.query('DELETE FROM users WHERE username = $1 AND parent_user = $2', [subUserToRemoveRef.email, superUser.username]);

        await logEvent(superUser.username, 'SUB_USER_DELETED', { sub_user_email: subUserToRemoveRef.email, credits_returned: subUserMain.credits, ip: req.ip });

        res.status(200).json({ message: `User ${subUserMain.username} removed and credits returned to parent.` });
    } catch (error) {
        console.error('Error deleting sub-user:', error);
        await logEvent(req.session.userId, 'SUB_USER_DELETION_FAILURE', { sub_user_id: id, reason: error.message, ip: req.ip });
        res.status(500).json({ error: 'Internal server error' });
    }
});

app.delete('/api/account/delete', async (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Not authenticated' });
    }

    try {
        const username = req.session.userId;
        await pool.query('DELETE FROM users WHERE username = $1', [username]);
        req.session.destroy(async err => {
            if (err) {
                console.error('Error destroying session after account deletion:', err);
                await logEvent(username, 'ACCOUNT_DELETION_FAILURE', { reason: 'Session destruction failed', ip: req.ip });
                return res.status(500).json({ error: 'Error deleting account.' });
            }
            await logEvent(username, 'ACCOUNT_DELETED', { ip: req.ip });
            res.status(200).json({ message: 'Account successfully deleted.' });
        });
    } catch (error) {
        console.error('Error deleting account:', error);
        await logEvent(req.session.userId, 'ACCOUNT_DELETION_FAILURE', { reason: error.message, ip: req.ip });
        res.status(500).json({ error: 'Internal server error during account deletion.' });
    }
});



app.post('/api/test/set-plan', async (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Not authenticated' });
    }

    const { plan } = req.body;
    const usersFilePath = path.join(__dirname, 'users.json');
    let users = [];

    try {
        const data = await fs.readFile(usersFilePath, 'utf8');
        users = JSON.parse(data);
    } catch (readError) {
        console.error('Error reading users.json:', readError);
        return res.status(500).json({ error: 'Error reading user data' });
    }

    const userIndex = users.findIndex(u => u.username === req.session.userId);

    if (userIndex === -1) {
        return res.status(404).json({ error: 'User not found' });
    }

    users[userIndex].plan = plan;

    switch (plan) {
        case 'freemium':
            users[userIndex].credits = 0;
            break;
        case 'solo':
            users[userIndex].credits = 10;
            break;
        case 'firm':
            users[userIndex].credits = 50;
            break;
        case 'lifetime':
            users[userIndex].credits = 1000;
            break;
    }

    await fs.writeFile(usersFilePath, JSON.stringify(users, null, 2), 'utf8');

    res.status(200).json({ message: `Plan set to ${plan}` });
});




// --- Server ---

// Test the database connection
pool.query('SELECT NOW()', (err, res) => {
  if (err) {
    console.error('Error connecting to the database', err.stack);
  } else {
    console.log('Database connected successfully');
  }
});

app.listen(port, () => {
    console.log(`Server running at http://localhost:${port}`);
});

module.exports = app;