// Keep the test gate strict, and retain actionable diagnostics on Codemagic.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawn}=require('node:child_process');
const directory=process.env.POLICY_TEST_LOG_DIR||os.tmpdir();
fs.mkdirSync(directory,{recursive:true});
const logPath=path.join(directory,'policy-tests.log'),summaryPath=path.join(directory,'policy-test-failures.txt');
const files=process.argv.slice(2);
if(!files.length)files.push(...fs.readdirSync('tests').filter(f=>f.endsWith('.test.cjs')).sort().map(f=>path.join('tests',f)));
const log=fs.createWriteStream(logPath);let output='',finished=false;
console.log('Node '+process.version+'; running '+files.length+' test files.');
const env={...process.env};delete env.NODE_TEST_CONTEXT;
const child=spawn(process.execPath,['--test','--test-reporter=tap',...files],{stdio:['ignore','pipe','pipe'],env});
function record(chunk){process.stdout.write(chunk);log.write(chunk);output+=chunk.toString();}
child.stdout.on('data',record);child.stderr.on('data',record);
function finish(code,signal,error){
 if(finished)return;finished=true;
 const failures=output.split(/\r?\n/).filter(line=>/^\s*not ok\s+\d+\s+-/.test(line));
 const summary=['Node '+process.version,'Exit code: '+(code??1)+(signal?' (signal '+signal+')':''),...failures,
  ...(error?[error.message]:[]),...(!failures.length&&code!==0?['No TAP failure name was emitted; inspect the full log.']:[])].join('\n')+'\n';
 fs.writeFileSync(summaryPath,summary);
 log.end(()=>{if(code!==0||signal||error)console.error('\nTEST FAILURE SUMMARY\n'+summary);console.log('Test log: '+logPath+'\nFailure summary: '+summaryPath);process.exitCode=code===0&&!signal&&!error?0:(code||1);});
}
child.on('error',error=>finish(1,null,error));child.on('close',(code,signal)=>finish(code,signal));
