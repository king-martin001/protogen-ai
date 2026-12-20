const test = require("node:test"), assert = require("node:assert");
const JSZip = require("jszip");
const { extractText } = require("./documents.js");
const zipOf = async files => { const z = new JSZip(); for (const k in files) z.file(k, files[k]); return z.generateAsync({ type: "nodebuffer" }); };

test("txt", async () => assert.match((await extractText("a.txt", Buffer.from("Hello Kenya"))).text, /Hello Kenya/));
test("docx", async () => {
  const b = await zipOf({ "word/document.xml": "<w:document><w:p><w:r><w:t>First &amp; line</w:t></w:r></w:p><w:p><w:r><w:t>Second</w:t></w:r></w:p></w:document>" });
  assert.equal((await extractText("a.docx", b)).text, "First & line\nSecond");
});
test("pptx", async () => {
  const b = await zipOf({ "ppt/slides/slide2.xml": "<a:p><a:t>Two</a:t></a:p>", "ppt/slides/slide1.xml": "<a:p><a:t>One</a:t></a:p>" });
  assert.equal((await extractText("a.pptx", b)).text, "Slide 1:\nOne\n\nSlide 2:\nTwo");
});
test("xlsx", async () => {
  const b = await zipOf({
    "xl/workbook.xml": '<workbook><sheets><sheet name="Sales" sheetId="1"/></sheets></workbook>',
    "xl/sharedStrings.xml": "<sst><si><t>Item</t></si><si><t>Tea</t></si></sst>",
    "xl/worksheets/sheet1.xml": '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1"><v>5</v></c></row><row r="2"><c r="A2" t="s"><v>1</v></c><c r="C2"><v>9</v></c></row></sheetData></worksheet>'
  });
  assert.equal((await extractText("a.xlsx", b)).text, 'Sheet "Sales":\nItem | 5\nTea |  | 9');
});
test("pdf", async () => {
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 100] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    null, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  const stream = "BT /F1 18 Tf 20 50 Td (Hello PDF world) Tj ET";
  objs[3] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  let pdf = "%PDF-1.4\n"; const offs = [];
  objs.forEach((o, i) => { offs.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = pdf.length; pdf += `xref\n0 6\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, "0") + " 00000 n \n").join("") + `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  assert.match((await extractText("a.pdf", Buffer.from(pdf))).text, /Hello PDF world/);
});
test("rejects wrong type, fake files and big files", async () => {
  await assert.rejects(extractText("a.exe", Buffer.from("x")), /Use a PDF/);
  await assert.rejects(extractText("a.pdf", Buffer.from("not a pdf")), /not a real PDF/);
  await assert.rejects(extractText("a.docx", Buffer.from("PK nope")), /not a real DOCX/);
  await assert.rejects(extractText("a.txt", Buffer.from([65, 0, 66])), /not a real TXT/);
  await assert.rejects(extractText("a.txt", Buffer.alloc(9 * 1024 * 1024, 65)), /over 8 MB/);
  await assert.rejects(extractText("a.docx", await zipOf({ "x.txt": "hi" })), /not a valid Word/);
});
test("long text is cut", async () => { const r = await extractText("a.txt", Buffer.from("a".repeat(20000))); assert.equal(r.truncated, true); assert.equal(r.used.length, 12000); });