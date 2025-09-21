const express = require('express');
require('dotenv').config();
const rateLimit = require('express-rate-limit');
const path = require('path');
const fs = require('fs').promises; // For file system operations
const bcrypt = require('bcrypt'); // For password hashing
const session = require('express-session'); // For session management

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
    secret: 'your_secret_key', // Replace with a strong secret in production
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

        const usersFilePath = path.join(__dirname, 'users.json');
        let users = [];

        try {
            const data = await fs.readFile(usersFilePath, 'utf8');
            users = JSON.parse(data);
        } catch (readError) {
            console.error('Error reading users.json:', readError);
            return res.status(500).send('Error');
        }

        const userIndex = users.findIndex(u => u.username === username);

        if (userIndex === -1) {
            console.error('ITN Error: User not found.');
            return res.status(404).send('Error');
        }

        // Update user's plan based on item_name
        if (item_name.includes('Solo Professional')) {
            users[userIndex].plan = 'solo';
            const currentEndDate = users[userIndex].subscriptionEndDate ? new Date(users[userIndex].subscriptionEndDate) : new Date();
            if (item_name.includes('month')) {
                currentEndDate.setMonth(currentEndDate.getMonth() + 1);
            } else if (item_name.includes('year')) {
                currentEndDate.setFullYear(currentEndDate.getFullYear() + 1);
            }
            users[userIndex].subscriptionEndDate = currentEndDate.toISOString();
        } else if (item_name.includes('Firm')) {
            users[userIndex].plan = 'firm';
            const currentEndDate = users[userIndex].subscriptionEndDate ? new Date(users[userIndex].subscriptionEndDate) : new Date();
            if (item_name.includes('month')) {
                currentEndDate.setMonth(currentEndDate.getMonth() + 1);
            } else if (item_name.includes('year')) {
                currentEndDate.setFullYear(currentEndDate.getFullYear() + 1);
            }
            users[userIndex].subscriptionEndDate = currentEndDate.toISOString();
        } else if (item_name.includes('Credits')) {
            const creditsPurchased = parseInt(item_name.split(' ')[0]);
            users[userIndex].credits += creditsPurchased;
        } else if (item_name.includes('Lifetime')) {
            users[userIndex].plan = 'lifetime';
            users[userIndex].subscriptionEndDate = '9999-12-31T23:59:59.999Z'; // A far-future date
        }


        await fs.writeFile(usersFilePath, JSON.stringify(users, null, 2), 'utf8');

        res.status(200).send('OK');
    } catch (error) {
        console.error('ITN Error:', error.message);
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
        const usersFilePath = path.join(__dirname, 'users.json');
        const data = await fs.readFile(usersFilePath, 'utf8');
        let users = JSON.parse(data);
        const userIndex = users.findIndex(u => u.username === req.session.userId);

        if (userIndex === -1) {
            return res.status(401).json({ error: 'Invalid user.' });
        }
        
        const user = users.find(u => u.username === req.session.userId);

        if (!user) {
            return res.status(401).json({ error: 'Invalid user.' });
        }
        
        // Determine which user's credits to check/deduct
        let targetUser = user;
        if (user.parent_user) {
            // If it's a sub-user, find the actual sub-user entry in the main array
            targetUser = users.find(u => u.username === user.username && u.parent_user === user.parent_user);
            if (!targetUser) {
                return res.status(401).json({ error: 'Invalid sub-user.' });
            }
        }

        if (targetUser.plan === 'freemium' && targetUser.credits <= 0) {
            return res.status(403).json({ error: 'You have no credits. Please purchase a plan or credits to perform a backward calculation.' });
        }

        if (targetUser.plan === 'solo' || targetUser.plan === 'firm' || targetUser.plan === 'lifetime') {
            if (targetUser.subscriptionEndDate && new Date(targetUser.subscriptionEndDate) > new Date()) {
                return next();
            }
        }
        
        if (targetUser.credits > 0) {
            targetUser.credits -= 1;
            await fs.writeFile(usersFilePath, JSON.stringify(users, null, 2), 'utf8');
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

    try {
        const usersFilePath = path.join(__dirname, 'users.json');
        let users = [];

        // Read existing users
        try {
            const data = await fs.readFile(usersFilePath, 'utf8');
            users = JSON.parse(data);
        } catch (readError) {
            // If file doesn't exist or is empty, start with an empty array
            if (readError.code === 'ENOENT' || readError instanceof SyntaxError) {
                users = [];
            } else {
                console.error('Error reading users.json:', readError);
                return res.status(500).json({ error: 'Internal server error.' });
            }
        }

        // Check for duplicate username
        if (users.some(user => user.username === username)) {
            return res.status(409).json({ error: 'Username already exists.' });
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10); // 10 salt rounds

        users.push({
            username,
            password: hashedPassword,
            plan: 'freemium',
            credits: 0,
            subscriptionEndDate: null
        });

        // Write updated users back to file
        await fs.writeFile(usersFilePath, JSON.stringify(users, null, 2), 'utf8');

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
        const usersFilePath = path.join(__dirname, 'users.json');
        let users = [];

        // Read existing users
        try {
            const data = await fs.readFile(usersFilePath, 'utf8');
            users = JSON.parse(data);
        } catch (readError) {
            // If file doesn't exist or is empty, no users to check against
            if (readError.code === 'ENOENT' || readError instanceof SyntaxError) {
                users = [];
            } else {
                console.error('Error reading users.json:', readError);
                return res.status(500).json({ error: 'Internal server error.' });
            }
        }

        // Find user
        let user = users.find(u => u.username === username);

        // If not a main user, check if it's a sub-user
        if (!user) {
            user = users.find(u => u.parent_user && u.username === username);
            if (user) {
                // For sub-users, password is not hashed in this simplified model
                if (password !== user.password) {
                    return res.status(401).json({ error: 'Invalid username or password.' });
                }
            } else {
                return res.status(401).json({ error: 'Invalid username or password.' });
            }
        } else {
            // Compare password for main users
            const passwordMatch = await bcrypt.compare(password, user.password);
            if (!passwordMatch) {
                return res.status(401).json({ error: 'Invalid username or password.' });
            }
        }

        // Set session
        req.session.userId = user.username;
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
        const usersFilePath = path.join(__dirname, 'users.json');
        const data = await fs.readFile(usersFilePath, 'utf8');
        const users = JSON.parse(data);
        const user = users.find(u => u.username === req.session.userId);

        if (!user) {
            return res.json({ loggedIn: false });
        }

        res.json({
            loggedIn: true,
            username: user.username,
            plan: user.plan,
            credits: user.credits,
            subscriptionEndDate: user.subscriptionEndDate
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
        const usersFilePath = path.join(__dirname, 'users.json');
        const data = await fs.readFile(usersFilePath, 'utf8');
        const users = JSON.parse(data);
        const user = users.find(u => u.username === req.session.userId);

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
        const usersFilePath = path.join(__dirname, 'users.json');
        const data = await fs.readFile(usersFilePath, 'utf8');
        const users = JSON.parse(data);
        const user = users.find(u => u.username === req.session.userId);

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

    if (users[userIndex].credits < allocatedCredits) {
        return res.status(400).json({ error: 'Not enough credits' });
    }

    if (!users[userIndex].sub_users) {
        users[userIndex].sub_users = [];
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
        parent_user: users[userIndex].username // Link to the superuser
    };

    // Deduct credits from superuser
    users[userIndex].credits -= allocatedCredits;

    // Add sub-user to the superuser's sub_users array
    users[userIndex].sub_users.push({ id: Date.now(), email, credits: allocatedCredits });

    // Add the new sub-user to the main users array
    users.push(newSubUser);

    await fs.writeFile(usersFilePath, JSON.stringify(users, null, 2), 'utf8');

    res.status(201).json({ newSubUser: { ...newSubUser, password: tempPassword } });
});

app.delete('/api/account/users/:id', async (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Not authenticated' });
    }

    const { id } = req.params;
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

    const superUser = users[userIndex];

    if (!superUser.sub_users) {
        superUser.sub_users = [];
    }

    // Find the sub-user to be removed from the superuser's sub_users array
    const subUserToRemoveRef = superUser.sub_users.find(u => u.id === parseInt(id));

    if (!subUserToRemoveRef) {
        return res.status(404).json({ error: `Sub-user not found in parent's list` });
    }

    // Find the actual sub-user entry in the main users array
    const subUserMainIndex = users.findIndex(u => u.username === subUserToRemoveRef.email && u.parent_user === superUser.username);

    if (subUserMainIndex === -1) {
        return res.status(404).json({ error: 'Sub-user not found in main user list' });
    }

    const subUserMain = users[subUserMainIndex];

    // Add remaining credits back to superuser
    superUser.credits += subUserMain.credits;

    // Remove sub-user from superuser's sub_users array
    superUser.sub_users = superUser.sub_users.filter(u => u.id !== parseInt(id));

    // Remove sub-user from the main users array
    users.splice(subUserMainIndex, 1);

    await fs.writeFile(usersFilePath, JSON.stringify(users, null, 2), 'utf8');

    res.status(200).json({ message: `User ${subUserMain.username} removed and credits returned to parent.` });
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

app.post('/api/set-plan-bypass-payment', async (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Not authenticated' });
    }

    const { plan, credits } = req.body;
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
    users[userIndex].credits = credits;

    await fs.writeFile(usersFilePath, JSON.stringify(users, null, 2), 'utf8');

    res.status(200).json({ message: `Plan set to ${plan} with ${credits} credits.` });
});


// --- Server ---

app.listen(port, () => {
    console.log(`Server running at http://localhost:${port}`);
});

module.exports = app;