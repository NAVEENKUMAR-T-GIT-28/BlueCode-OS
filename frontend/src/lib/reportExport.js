// Render the report as searchable text, without html2pdf's blocking overlay.
export function reportLines(root) {
  return [...root.querySelectorAll('header, section')].flatMap(section => {
    const lines = (section.innerText || '').split(/\n+/).map(s=>s.trim()).filter(Boolean);
    return [{heading:true,text:lines.shift()||'Report'},...lines.map(text=>({text}))];
  });
}
export function writeReport(pdf, lines) {
  let y=19;
  const page=()=>{pdf.addPage();y=19;};
  for(const line of lines){
    pdf.setFont('helvetica',line.heading?'bold':'normal');
    pdf.setFontSize(line.heading?13:10);
    pdf.setTextColor(...(line.heading?[29,78,216]:[30,41,59]));
    const rows=pdf.splitTextToSize(line.text.replace(/—/g,'-').replace(/·/g,'-').replace(/[“”]/g,'"').replace(/[‘’]/g,"'"),178);
    if(line.heading&&y+rows.length*6+12>279)page();
    for(const row of rows){if(y>279)page();pdf.text(row,16,y);y+=line.heading?6:5;}
    y+=line.heading?3:1;
  }
  const n=pdf.getNumberOfPages();
  for(let i=1;i<=n;i++){pdf.setPage(i);pdf.setFont('helvetica','normal');pdf.setFontSize(9);pdf.setTextColor(100,116,139);pdf.text(`BlueCode-OS | ${i} / ${n}`,16,289);}
}
