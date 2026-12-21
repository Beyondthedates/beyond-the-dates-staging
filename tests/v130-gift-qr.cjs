// Produce a raster QR from the actual existing encoder; no secret or customer data.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const js=fs.readFileSync(require.resolve('../christmas-pilot.js'),'utf8');
assert.match(js,/GIFT=BASE\+'christmas-pilot\.html'/);
assert.match(js,/makeQr\(GIFT\)/);
const ctx={};ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);vm.runInContext(fs.readFileSync(require.resolve('../operations-qr-encoder.js'),'utf8'),ctx);
const url='https://beyondthedates.github.io/beyond-the-dates-staging/christmas-pilot.html',m=ctx.BtdQR(url),k=6,w=(m.length+8)*k;
const pixels=Buffer.alloc(w*w,255);
m.forEach((row,y)=>row.forEach((v,x)=>{if(v)for(let a=0;a<k;a++)pixels.fill(0,((y+4)*k+a)*w+(x+4)*k,((y+4)*k+a)*w+(x+5)*k)}));
fs.writeFileSync(process.argv[2],Buffer.concat([Buffer.from('P5\n'+w+' '+w+'\n255\n'),pixels]));
console.log('PASS generated generic activation QR; no code in URL');
