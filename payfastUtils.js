const crypto = require('crypto');

function createPayFastForm(paymentData, merchantId, merchantKey, returnUrl, cancelUrl, notifyUrl, passphrase) {
    const payfastUrl = 'https://sandbox.payfast.co.za/eng/process'; // Use 'https://www.payfast.co.za/eng/process' for live transactions

    const data = {
        merchant_id: merchantId,
        merchant_key: merchantKey,
        return_url: returnUrl,
        cancel_url: cancelUrl,
        notify_url: notifyUrl,
        ...paymentData
    };

    let dataString = '';
    for (const key in data) {
        if (data.hasOwnProperty(key)) {
            dataString += `${key}=${encodeURIComponent(data[key]).replace(/%20/g, '+')}&`;
        }
    }

    // Remove the last ampersand
    dataString = dataString.slice(0, -1);

    // Append the passphrase
    const signatureString = `${dataString}&passphrase=${passphrase}`;

    // Generate the MD5 signature
    const signature = crypto.createHash('md5').update(signatureString).digest('hex');

    // Add the signature to the data
    data.signature = signature;

    // Generate the HTML form
    let formHtml = `<form action="${payfastUrl}" method="post" id="payfast-form">`;
    for (const key in data) {
        if (data.hasOwnProperty(key)) {
            formHtml += `<input type="hidden" name="${key}" value="${data[key]}">`;
        }
    }
    formHtml += '</form>';

    return formHtml;
}

async function verifyItn(itnData, merchantId, merchantKey, passphrase) {
    return new Promise((resolve, reject) => {
        const payfastUrl = 'https://sandbox.payfast.co.za/eng/query/validate';

        // Create the data string for validation
        let dataString = '';
        for (const key in itnData) {
            if (itnData.hasOwnProperty(key) && key !== 'signature') {
                dataString += `${key}=${encodeURIComponent(itnData[key]).replace(/%20/g, '+')}&`;
            }
        }
        dataString = dataString.slice(0, -1);

        // Create the signature
        const signatureString = `${dataString}&passphrase=${passphrase}`;
        const signature = crypto.createHash('md5').update(signatureString).digest('hex');

        if (signature === itnData.signature) {
            // Signature is valid, now validate with PayFast server
            const request = require('https');
            const querystring = require('querystring');

            const postData = querystring.stringify(itnData);

            const options = {
                hostname: 'sandbox.payfast.co.za',
                path: 'eng/query/validate',
                method: 'POST',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                    'Content-Length': Buffer.byteLength(postData)
                }
            };

            const req = request.request(options, (res) => {
                let data = '';
                res.on('data', (chunk) => {
                    data += chunk;
                });
                res.on('end', () => {
                    if (data === 'VALID') {
                        resolve(true);
                    } else {
                        reject(new Error('ITN validation failed'));
                    }
                });
            });

            req.on('error', (e) => {
                reject(new Error(`Problem with request: ${e.message}`));
            });

            req.write(postData);
            req.end();

        } else {
            reject(new Error('Signatures do not match'));
        }
    });
}


module.exports = { createPayFastForm, verifyItn };