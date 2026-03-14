// BulkFlow — Netlify Function for Daraja M-Pesa STK Push
// This runs on the server so CORS is not an issue

const CONSUMER_KEY    = 'DmDtOKpidS3UCPWku7n3cDS9pvmaWlxULqXIKVq5n8GrHsPX';
const CONSUMER_SECRET = 'GWXLSkipcl7I08GcVEzF6rzWx5LQ1fF43yGixYBUEGH3O0q0NqB6kMhCzmCnG7Yz';
const SHORTCODE       = '174379';
const PASSKEY         = 'bfb279f9aa9bdbcf158e97dd71a467cd2e0c893059b10f78e6b72ada1ed2c919';
const CALLBACK_URL    = 'https://bulkfloww.netlify.app/mpesa/callback';
const BASE_URL        = 'https://sandbox.safaricom.co.ke';

exports.handler = async (event) => {
  // Allow CORS
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json'
  };

  // Handle preflight
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  try {
    const { phone, amount } = JSON.parse(event.body);

    if (!phone || !amount) {
      return { statusCode: 400, headers, body: JSON.stringify({ error: 'Phone and amount required' }) };
    }

    // Format phone number
    let formattedPhone = phone.replace(/\s/g, '');
    if (formattedPhone.startsWith('0')) formattedPhone = '254' + formattedPhone.slice(1);
    if (formattedPhone.startsWith('+')) formattedPhone = formattedPhone.slice(1);

    // Step 1 — Get access token
    const credentials = Buffer.from(CONSUMER_KEY + ':' + CONSUMER_SECRET).toString('base64');
    const tokenRes = await fetch(BASE_URL + '/oauth/v1/generate?grant_type=client_credentials', {
      method: 'GET',
      headers: { 'Authorization': 'Basic ' + credentials }
    });
    const tokenData = await tokenRes.json();
    const token = tokenData.access_token;

    if (!token) {
      return { statusCode: 500, headers, body: JSON.stringify({ error: 'Failed to get M-Pesa token' }) };
    }

    // Step 2 — Generate timestamp and password
    const now = new Date();
    const timestamp =
      now.getFullYear().toString() +
      String(now.getMonth() + 1).padStart(2, '0') +
      String(now.getDate()).padStart(2, '0') +
      String(now.getHours()).padStart(2, '0') +
      String(now.getMinutes()).padStart(2, '0') +
      String(now.getSeconds()).padStart(2, '0');

    const password = Buffer.from(SHORTCODE + PASSKEY + timestamp).toString('base64');

    // Step 3 — Send STK Push
    const stkRes = await fetch(BASE_URL + '/mpesa/stkpush/v1/processrequest', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        BusinessShortCode: SHORTCODE,
        Password: password,
        Timestamp: timestamp,
        TransactionType: 'CustomerPayBillOnline',
        Amount: Math.ceil(amount),
        PartyA: formattedPhone,
        PartyB: SHORTCODE,
        PhoneNumber: formattedPhone,
        CallBackURL: CALLBACK_URL,
        AccountReference: 'BulkFlow',
        TransactionDesc: 'BulkFlow Order Payment'
      })
    });

    const stkData = await stkRes.json();

    if (stkData.ResponseCode === '0') {
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({
          success: true,
          message: 'STK Push sent successfully',
          checkoutRequestId: stkData.CheckoutRequestID
        })
      };
    } else {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          success: false,
          error: stkData.errorMessage || stkData.ResponseDescription || 'STK Push failed'
        })
      };
    }

  } catch (err) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: err.message || 'Server error' })
    };
  }
};
