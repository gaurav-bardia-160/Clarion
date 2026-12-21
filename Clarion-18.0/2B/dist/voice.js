(() => {
  'use strict';
  function check(file){
    return file instanceof Blob && /\.(mp3|wav|ogg|m4a|opus|webm)$/i.test(file.name) && file.size>0 && file.size<=15000000;
  }
  // Explicit local audio only. No paths, account information, conversation or business context go to this boundary.
  function input(file){
    if(!check(file))throw Error('Choose a supported audio file up to 15 MB.');
    return Object.freeze({version:1,format:file.name.split('.').pop().toLowerCase(),audio:file.slice(0,file.size)});
  }
  function validate(result){
    return Boolean(result && Object.getPrototypeOf(result)===Object.prototype &&
      Object.keys(result).sort().join('|')==='text|version' && result.version===1 && typeof result.text==='string' &&
      result.text.trim() && result.text.length<=12000 && !result.text.includes('\u0000'));
  }
  function reviewed(audio,v){
    const reference=v.reference?.trim(),thread=v.thread?.trim(),sender=v.sender?.trim();
    if(!check(audio)|| !reference || reference.length>120 || thread?.length>120 || sender?.length>120 ||
      !validate({text:v.transcript,version:1}) || v.verified!=='on')throw Error('Check the recording, reference and transcript before review.');
    return {name:'Voice note · '+reference+' · '+audio.name,text:v.transcript.trim(),
      message:{channel:'Manual transcript',reference,thread,sender,processing:'Manually checked before record review'}};
  }
  globalThis.ClareonVoice=Object.freeze({input,validate,check,reviewed});
})();
