const axios = require('axios');

async function testApi() {
  try {
    const response = await axios.post('http://localhost:5000/api/users', {
      email: 'yourtest@example.com',
      city: 'Mumbai',
      threshold: 80,
    });
    console.log('Success:', response.data);
  } catch (err) {
    console.error('Error:', err.response?.data || err.message);
  }
}

testApi();