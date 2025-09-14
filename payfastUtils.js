const crypto = require('crypto');

function generateSignature(data, passphrase) {
    // Sort the data by key
    const sortedKeys = Object.keys(data).sort();
    let stringToHash = '';

    for (const key of sortedKeys) {
        if (data[key] !== null && data[key] !== undefined) {
            stringToHash += `${key}=${encodeURIComponent(data[key].toString()).replace(/%20/g, '+')}&`;
        }
    }

    // Remove the trailing '&'
    stringToHash = stringToHash.slice(0, -1);

    if (passphrase) {
        stringToHash += `&passphrase=${encodeURIComponent(passphrase).replace(/%20/g, '+')}`;
    }

    return crypto.createHash('md5').update(stringToHash).digest('hex');
}

function createPayFastForm(paymentData, merchantId, merchantKey, returnUrl, cancelUrl, notifyUrl) {
    const data = {
        merchant_id: merchantId,
        merchant_key: merchantKey,
        return_url: returnUrl,
        cancel_url: cancelUrl,
        notify_url: notifyUrl,
        name_first: paymentData.name_first || '',
        name_last: paymentData.name_last || '',
        email_address: paymentData.email_address || '',
        m_payment_id: paymentData.m_payment_id || '',
        amount: paymentData.amount,
        item_name: paymentData.item_name,
        item_description: paymentData.item_description || '',
        // Add other fields as needed, e.g., custom_str1, custom_int1
    };

    const signature = generateSignature(data, process.env.PAYFAST_PASSPHRASE);
    data.signature = signature;

    let formHtml = '<form action="https://www.payfast.co.za/eng/process" method="post" id="payfast_form">';
    for (const key in data) {
        formHtml += `<input type="hidden" name="${key}" value="${data[key]}" />`;
    }
    formHtml += '<input type="submit" value="Pay Now" style="display:none;"></form>';
    formHtml += '<script>document.getElementById("payfast_form").submit();</script>';
    return formHtml;
}

async function verifyItn(itnData, merchantId, merchantKey, passphrase) {
    const pfOutput = { ...itnData }; // Create a copy to manipulate

    // Remove the signature from the data
    const signature = pfOutput.signature;
    delete pfOutput.signature;

    // Re-generate the signature
    const generatedSignature = generateSignature(pfOutput, passphrase);

    // Check if the signatures match
    if (generatedSignature !== signature) {
        throw new Error('Signatures do not match');
    }

    // Verify the merchant ID and key
    if (pfOutput.merchant_id !== merchantId || pfOutput.merchant_key !== merchantKey) {
        throw new Error('Merchant ID or Key mismatch');
    }

    // Verify the ITN request came from PayFast
    const validationUrl = `https://www.payfast.co.za/eng/query/validate`;
    const response = await fetch(validationUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(itnData).toString()
    });

    const validationResult = await response.text();

    if (validationResult !== 'VALID') {
        throw new Error('ITN validation failed');
    }

    return true;
}

module.exports = { generateSignature, createPayFastForm, verifyItn };