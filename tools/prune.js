const {execSync}=require('child_process'), fs=require('fs');
const dir='/home/claude/runestone/';
for(let round=0;round<12;round++){
  const txt=['engine.js','content.js','art.js','index.html'].map(f=>fs.readFileSync(dir+f,'utf8')).join('\n');
  const decl=execSync('node --expose-internals /tmp/tools/decls.js').toString().trim().split('\n').map(l=>l.split(' '));
  const dead=[],other=[];
  for(const [name,range,kind] of decl){ if(name.includes('+'))continue; const c=(txt.match(new RegExp('(?<![\\w$])'+name.replace(/\$/g,'\\$')+'(?![\\w$])','g'))||[]).length;
    if(c<=1){ (kind==='fn'||kind==='ArrowFunctionExpression'?dead:other).push(name+'@'+range); } }
  console.log('round',round,'dead',dead.join(' '),'| other unused:',other.join(' '));
  if(!dead.length)break;
  console.log(execSync('node --expose-internals /tmp/tools/decls.js del '+dead.map(d=>d.split('@')[0]).join(',')).toString().trim());
}
