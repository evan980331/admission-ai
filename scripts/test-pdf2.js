const pdf = require('pdf-parse');
const fs = require('fs');

async function main() {
  try {
    const dataBuffer = fs.readFileSync('D:/落點/data/raw/university/nccu/06_111_application_stars_stats.pdf');
    const uint8 = new Uint8Array(dataBuffer);
    const data = await pdf(uint8);
    console.log('Pages:', data.numpages);
    console.log('Text length:', data.text ? data.text.length : 'no text');
    if (data.text) {
      console.log('First 500 chars:', data.text.substring(0, 500));
    }
    console.log('Info:', JSON.stringify(data.info ? Object.keys(data.info) : 'no info'));
  } catch (e) {
    console.error('Error:', e.message);
  }
}

main();
