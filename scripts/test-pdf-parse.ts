const { PDFParse } = require('pdf-parse');
const fs = require('fs');
const dataBuffer = fs.readFileSync('D:/落點/data/raw/university/nccu/06_111_application_stars_stats.pdf');
const parser = new PDFParse(dataBuffer);
parser.then(data => {
  console.log('Pages:', data.numpages);
  console.log('Text length:', data.text.length);
  console.log('First 800 chars:', data.text.substring(0, 800));
}).catch(e => console.error(e.message));
