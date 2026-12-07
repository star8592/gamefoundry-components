import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const roots=JSON.parse(await fs.readFile(new URL('./sources.json',import.meta.url),'utf8'));
const token=process.env.GITHUB_TOKEN||process.env.GH_TOKEN;
const headers={'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'gamefoundry-components-intake',...(token?{Authorization:'Bearer '+token}:{})};
async function get(path){
 const url=new URL(path,'https://api.github.com/');
 if(url.origin!=='https://api.github.com')throw Error('Invalid API origin');
 const r=await fetch(url,{headers,signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error('HTTP '+r.status+' '+url.pathname);
 return r.json();
}
const categories={
 sky:/\bsky\b|atmospher|scattering|aerial.?perspective/i,clouds:/cloud|volumetric/i,terrain:/terrain|height.?field|clipmap|cdlod|quadtree/i,
 water:/ocean|water|gerstner|fft|buoyancy|wake|foam/i,vegetation:/grass|forest|tree|foliage|scatter/i,
 lighting:/shadow|lighting|reflection|caustic|bloom|tone.?map/i,animation:/animation|skeleton|ik.?solver|retarget/i,
 physics:/physics|collision|rigid.?body|constraint/i,particles:/particle|smoke|fire|fluid/i,buildings:/building|city|dungeon|architecture/i,
 audio:/audio|sound|spatial.?sound/i,navigation:/navmesh|pathfind|steering/i,material:/shader|material|wgsl|glsl|tsl/i
};
const isCode=p=>/\.(m?js|tsx?|wgsl|glsl|vert|frag)$/.test(p)&&!/(^|\/)(node_modules|dist|build|test|tests|\.github|docs|media|vendor|third_party)(\/|$)/i.test(p);
function rank(p){return (/^(src|packages|lib)\//.test(p)?5:0)+(/index\.(js|ts)$/.test(p)?3:0)+(/(example|demo|story)/i.test(p)?-4:0)-p.split('/').length*.25}
function signatures(s){
 const exports=[...s.matchAll(/\bexport\s+(?:default\s+)?(?:(?:async\s+)?function|class|const|let|interface|type)\s+([\w$]+)/g)].map(m=>m[1]);
 const imports=[...s.matchAll(/(?:from\s*|import\s*)['"]([^'"]+)['"]/g)].map(m=>m[1]);
 return {exports:[...new Set(exports)].slice(0,24),imports:[...new Set(imports)].slice(0,32)};
}
const errors=[],projects=[];
try{
 const date=new Date(Date.now()-7*864e5).toISOString().slice(0,10);
 const q=encodeURIComponent('is:public archived:false pushed:>='+date+' (threejs OR webgpu) in:description,topics');
 const d=await get('/search/repositories?per_page=12&sort=updated&q='+q);
 for(const r of d.items||[])if(r.stargazers_count>=5&&!roots.includes(r.full_name))roots.push(r.full_name);
}catch(e){errors.push({phase:'discovery',error:e.message})}
for(const name of roots.slice(0,20)){
 try{
  if(!/^[\w.-]+\/[\w.-]+$/.test(name))continue;
  const r=await get('/repos/'+name);
  if(r.private||r.archived)continue;
  const commit=await get('/repos/'+name+'/commits/'+encodeURIComponent(r.default_branch));
  const sha=commit.sha;
  const tree=await get('/repos/'+name+'/git/trees/'+commit.commit.tree.sha+'?recursive=1');
  const paths=tree.tree.filter(x=>x.type==='blob'&&isCode(x.path));
  const modules=[];
  for(const [cap,re] of Object.entries(categories)){
   const matches=paths.filter(x=>re.test(x.path)).sort((a,b)=>rank(b.path)-rank(a.path)||a.path.localeCompare(b.path));
   if(!matches.length)continue;
   const candidate=matches[0];let api=null;
   if(candidate.size<=120000&&modules.length<5){
    try{const blob=await get('/repos/'+name+'/git/blobs/'+candidate.sha);api=signatures(Buffer.from(blob.content,'base64').toString('utf8'))}catch(e){errors.push({repo:name,path:candidate.path,error:e.message})}
   }
   modules.push({capability:cap,paths:matches.slice(0,8).map(x=>({path:x.path,blob:x.sha,bytes:x.size})),api,state:'candidate—not built or verified'});
  }
  projects.push({repo:name,revision:sha,defaultBranch:r.default_branch,license:r.license?.spdx_id||'unknown',stars:r.stargazers_count,updated:r.pushed_at,treeTruncated:!!tree.truncated,modules});
  console.log(name,sha,modules.length,'capabilities');
 }catch(e){errors.push({repo:name,error:e.message})}
}
await fs.mkdir(new URL('../intake/',import.meta.url),{recursive:true});
await fs.writeFile(new URL('../intake/latest.json',import.meta.url),JSON.stringify({schema:1,generatedAt:new Date().toISOString(),projects,errors},null,2)+'\n');
if(!projects.length)throw Error('No repository inspected');
