// Two differently-sized pages with searchable text, outline and an internal link.
export function pdfFixture(){
 const stream=text=>`<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`;
 const objects=[
 '<< /Type /Catalog /Pages 2 0 R /Outlines 9 0 R >>',
 '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
 '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R /Annots [8 0 R] >>',
 '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 800 600] /Resources << /Font << /F1 5 0 R >> >> /Contents 7 0 R >>',
 '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
 stream('BT /F1 22 Tf 50 700 Td (Codex Reader - needle page one) Tj 0 -60 Td (Go to page two) Tj ET'),
 stream('BT /F1 22 Tf 50 500 Td (Codex Reader - needle page two) Tj ET'),
 '<< /Type /Annot /Subtype /Link /Rect [50 630 240 660] /Border [0 0 1] /Dest [4 0 R /Fit] >>',
 '<< /Type /Outlines /First 10 0 R /Last 10 0 R /Count 1 >>',
 '<< /Title (Chapter two) /Parent 9 0 R /Dest [4 0 R /Fit] >>'];
 let body='%PDF-1.4\n',offsets=[0];objects.forEach((obj,i)=>{offsets.push(Buffer.byteLength(body));body+=`${i+1} 0 obj\n${obj}\nendobj\n`;});const xref=Buffer.byteLength(body);body+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`+offsets.slice(1).map(n=>`${String(n).padStart(10,'0')} 00000 n \n`).join('');body+=`trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;return Buffer.from(body);
}
