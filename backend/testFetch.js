require('dotenv').config();
const axios = require('axios');

const API_KEY = process.env.CPCB_API_KEY;
const RESOURCE_ID = '3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69';

async function testFetch() {
  try {
    const response = await axios.get(
      `https://api.data.gov.in/resource/${RESOURCE_ID}`,
      {
        params: {
          'api-key': API_KEY,
          format: 'json',
          limit: 10,
        },
      }
    );

    console.log('Success! Sample data:');
    console.log(JSON.stringify(response.data.records, null, 2));
  } catch (err) {
    console.error('Error fetching data:', err.response?.data || err.message);
  }
}

testFetch();