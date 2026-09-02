const axios = require('axios');
async function run() {
  try {
    const loginRes = await axios.post('http://localhost:5500/admin/auth/login', {
      email: 'admin@idealplayabacus.com',
      password: 'password123'
    }, {
      validateStatus: () => true
    });
    const cookie = loginRes.headers['set-cookie'] ? loginRes.headers['set-cookie'].join('; ') : '';
    console.log('Login status:', loginRes.status);
    if (!cookie) {
      console.log('No cookie!');
      return;
    }
    const res = await axios.get('http://localhost:5500/competitions/admin/certificate-requests/1/download', {
      headers: { Cookie: cookie },
      responseType: 'arraybuffer',
      validateStatus: () => true
    });
    console.log('Download status:', res.status);
    console.log('Content-Type:', res.headers['content-type']);
    require('fs').writeFileSync('api-out.pdf', res.data);
    console.log('File size:', res.data.length);
  } catch(e) { console.error(e.message); }
}
run();
