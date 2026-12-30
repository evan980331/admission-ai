const { PDFParse } = require('pdf-parse');
const fs = require('fs');
const dataBuffer = fs.readFileSync('D:/落點/data/raw/university/nccu/06_111_application_stars_stats.pdf');
const uint8 = new Uint8Array(dataBuffer);
const inst = new PDFParse(uint8);
inst.load().then(() => {
  console.log('Inst keys after load:', Object.keys(inst));
  console.log('Doc keys:', inst.doc ? Object.keys(inst.doc) : 'no doc');
  // Try getText
  const result = inst.getText();
  console.log('getText result type:', typeof result);
  console.log('getText result:', JSON.stringify(result).substring(0, 500));
}).catch(e => console.error(e.message));
