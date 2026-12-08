import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const data=JSON.parse(readFileSync(new URL('../intake/visual-tech-cards.json',import.meta.url)))
test('unique revision-pinned cards without unsupported readiness claims',()=>{
 const ids=new Set()
 for(const c of data.cards){
  assert.ok(!ids.has(c.id));ids.add(c.id)
  assert.match(c.revision,/^[a-f0-9]{40}$/)
  assert.ok(c.paths.length && c.codeLicense==='MIT' && c.assetLicense)
  if(c.readyToUse) assert.ok(c.adapter && c.runtimeEvidence && c.stage==='integrated')
  if(c.stage!=='integrated') assert.equal(c.readyToUse,false)
 }
})
test('research is independent from permission to distribute an implementation',()=>{
 for(const c of data.cards){
  assert.equal(c.researchBlockedByLicense,false)
  assert.ok(c.absorptionRoutes.includes('independent-implementation'))
  if(c.readyToUse){
   assert.notEqual(c.releaseRoute,'undecided')
   assert.ok(c.implementationEvidence)
  }
 }
})
