const DEFAULT_MINUTES=10;
const MAX_MINUTES=28*24*60;
function muteMinutes(value){
 const minutes=value??DEFAULT_MINUTES;
 if(!Number.isInteger(minutes)||minutes<1||minutes>MAX_MINUTES)throw Error("Choose a mute duration between 1 minute and 28 days.");
 return minutes;
}
module.exports={DEFAULT_MINUTES,MAX_MINUTES,muteMinutes};
