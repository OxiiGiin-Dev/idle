// node --expose-internals decls.js [del name1,name2,...]  : list top-level declarations of engine.js (name start-end), or delete the named ones
const acorn=require('internal/deps/acorn/acorn/dist/acorn'), fs=require('fs');
const f=process.env.F||'/home/claude/runestone/engine.js'; let src=fs.readFileSync(f,'utf8');
const ast=acorn.parse(src,{ecmaVersion:'latest',locations:true});
let body=ast.body; if(body.length<=3){ const b=body.find(n=>n.type==='BlockStatement'); if(b) body=b.body; }
const out=[];
for(const n of body){ if(n.type==='FunctionDeclaration') out.push({name:n.id.name,n,kind:'fn'});
  else if(n.type==='VariableDeclaration'&&n.declarations.length===1&&n.declarations[0].id.type==='Identifier'){ const d=n.declarations[0]; out.push({name:d.id.name,n,kind:d.init?d.init.type:'none'}); }
  else if(n.type==='VariableDeclaration') out.push({name:n.declarations.map(d=>d.id.name||'?').join('+'),n,kind:'multi'}); }
if(process.argv[2]==='del'){ const names=new Set(process.argv[3].split(',')); const cut=out.filter(o=>names.has(o.name)).sort((a,b)=>b.n.start-a.n.start);
  for(const o of cut){ let e=o.n.end; while(src[e]===' ')e++; if(src.startsWith('//',e)){ while(src[e]!=='\n')e++; } if(src[e]==='\n')e++; let s=o.n.start; src=src.slice(0,s)+src.slice(e); names.delete(o.name); }
  fs.writeFileSync(f,src); console.log('deleted',cut.length,'not found:',[...names].join(',')); }
else for(const o of out) console.log(o.name, o.n.loc.start.line+'-'+o.n.loc.end.line, o.kind);
