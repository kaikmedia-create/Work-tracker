/** Read-only renderer diagnostics, using the real application viewer. */
const before='get mesh(){return mesh;},';
const after=before+"get renderDiagnostics(){return viewer?{software:!!viewer.isSoftware,shadowReady:!!viewer.shadowState?.ready,glError:viewer.gl?.getError()||0}:null;},";
const marker='\n/* relief-launch-2:public/app.js */\n';
export function applyLaunch(files){
 const source=files['public/app.js'];if(source===undefined||source.endsWith(marker))return files;
 if(source.split(before).length!==2)throw Error('Unbekannter Launch-Ausgangsstand: public/app.js');
 files['public/app.js']=source.replace(before,after)+marker;return files;
}
export function unapplyLaunch(name,source){
 if(name!=='public/app.js'||!source.endsWith(marker))return source;
 const base=source.slice(0,-marker.length);if(base.split(after).length!==2)throw Error('Beschädigte Launch-Diagnostik.');
 return base.replace(after,before);
}
