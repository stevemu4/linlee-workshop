// A small STORE-only ZIP writer for the fixed set of Open XML parts.
// No ZIP input is parsed, and each filename is produced by the exporter.
const utf8 = new TextEncoder();
const crcTable = Uint32Array.from({ length:256 }, (_, i) => {
  let n=i;
  for(let bit=0;bit<8;bit++) n=(n & 1) ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function crc32(bytes) {
  let n=0xffffffff;
  for(const byte of bytes) n=crcTable[(n ^ byte) & 255] ^ (n >>> 8);
  return (n ^ 0xffffffff) >>> 0;
}
function header(size, signature) {
  const bytes=new Uint8Array(size), view=new DataView(bytes.buffer);
  view.setUint32(0,signature,true);
  return {bytes,u16:(offset,n)=>view.setUint16(offset,n,true),u32:(offset,n)=>view.setUint32(offset,n,true)};
}
export function archive(files, mime) {
  const locals=[], directory=[];
  let position=0, directoryLength=0;
  for(const [path,content] of files) {
    const name=utf8.encode(path), bytes=typeof content==='string'?utf8.encode(content):content;
    const crc=crc32(bytes), l=header(30,0x04034b50), c=header(46,0x02014b50);
    l.u16(4,20);l.u16(6,0x0800);l.u16(12,33);l.u32(14,crc);l.u32(18,bytes.length);l.u32(22,bytes.length);l.u16(26,name.length);
    c.u16(4,20);c.u16(6,20);c.u16(8,0x0800);c.u16(14,33);c.u32(16,crc);c.u32(20,bytes.length);c.u32(24,bytes.length);c.u16(28,name.length);c.u32(42,position);
    locals.push(l.bytes,name,bytes);directory.push(c.bytes,name);
    position+=30+name.length+bytes.length;directoryLength+=46+name.length;
  }
  const end=header(22,0x06054b50);end.u16(8,files.length);end.u16(10,files.length);end.u32(12,directoryLength);end.u32(16,position);
  return new Blob([...locals,...directory,end.bytes],{type:mime});
}
