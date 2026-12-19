const DEFAULT_MINUTES=10;
const MAX_MINUTES=28*24*60;
function muteMinutes(value){
 const minutes=value??DEFAULT_MINUTES;
 if(!Number.isInteger(minutes)||minutes<1||minutes>MAX_MINUTES)throw Error("Choose a mute duration between 1 minute and 28 days.");
 return minutes;
}
// Shared parser for the /mute and /timeout duration field. A bare number is minutes.
function parseDuration(value,maxDays=28){
 if(typeof value!=="string"||!value.trim()||value.length>60)throw Error("Enter a duration like 30s, 15m, 2h, 3d or 1w.");
 const raw=value.trim().toLowerCase();
 let ms=0;
 if(/^\d+$/.test(raw))ms=Number(raw)*60000;
 else{
  const parts=raw.match(/\d+\s*[smhdw]/g)||[],used=new Set();
  if(!parts.length||parts.join("").replace(/\s/g,"")!==raw.replace(/\s/g,""))throw Error("Use seconds, minutes, hours, days or weeks (e.g. 1h 30m).");
  for(const part of parts){const unit=part.slice(-1),n=Number(part.slice(0,-1).trim());if(used.has(unit))throw Error("Use each time unit only once.");used.add(unit);ms+=n*({s:1000,m:60000,h:3600000,d:86400000,w:604800000}[unit]);}
 }
 if(!Number.isSafeInteger(ms)||ms<1000||ms>maxDays*86400000)throw Error("Duration must be between 1 second and "+maxDays+" days.");
 let remaining=ms/1000;const units=[];
 for(const [unit,seconds] of [["day",86400],["hour",3600],["minute",60],["second",1]]){const n=Math.floor(remaining/seconds);remaining%=seconds;if(n)units.push(n+" "+unit+(n===1?"":"s"));}
 return {ms,label:units.join(" ")};
}
module.exports={DEFAULT_MINUTES,MAX_MINUTES,muteMinutes,parseDuration};
