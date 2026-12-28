/** Geometry-first release layer. Reversible so verified historical releases remain reconstructible. */
export const FIDELITY_RELEASE='28-fidelity-1';
const rules={
  "public/viewer.js": [
    [
      "uniform bool useAir;out vec4 frag;",
      "uniform bool useAir;uniform highp sampler2DShadow shadowMap;uniform mat4 shadowMatrix;uniform bool useShadow;uniform float shadowTexel;out vec4 frag;"
    ],
    [
      "float light=.52+.36*max",
      "float visibility=1.;if(useShadow){vec4 clip=shadowMatrix*vec4(p,1.);vec3 q=clip.xyz/clip.w*.5+.5;if(all(greaterThan(q,vec3(0.)))&&all(lessThan(q,vec3(1.)))){visibility=0.;float bias=max(.00008,.00035*(1.-max(n.z,0.)));for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)visibility+=texture(shadowMap,vec3(q.xy+vec2(float(x),float(y))*shadowTexel,q.z-bias))/9.;}}float light=.52+.36*visibility*max"
    ],
    [
      "if(useAir&&surface>.99)",
      "if(useAir&&surface>.99&&n.z>.25)"
    ],
    [
      "this.resizeObserver=new ResizeObserver",
      "this.shadowState={dirty:true,ready:false};\n  this.shadowLoc={map:gl.getUniformLocation(this.program,'shadowMap'),matrix:gl.getUniformLocation(this.program,'shadowMatrix'),enabled:gl.getUniformLocation(this.program,'useShadow'),texel:gl.getUniformLocation(this.program,'shadowTexel')};\n  try{const size=Math.min(2048,gl.getParameter(gl.MAX_TEXTURE_SIZE)),depth=gl.createTexture(),fbo=gl.createFramebuffer();this.shadowState={dirty:true,ready:false,size,depth,fbo};\n   gl.bindTexture(gl.TEXTURE_2D,depth);gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,size,size,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);\n   for(const [key,value]of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE],[gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE],[gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL]])gl.texParameteri(gl.TEXTURE_2D,key,value);\n   const program=gl.createProgram();gl.attachShader(program,shader(gl.VERTEX_SHADER,'#version 300 es\\nin vec3 position;uniform float size;uniform mat4 matrix;void main(){gl_Position=matrix*vec4(position/size,1.);}'));gl.attachShader(program,shader(gl.FRAGMENT_SHADER,'#version 300 es\\nprecision highp float;void main(){}'));gl.bindAttribLocation(program,gl.getAttribLocation(this.program,'position'),'position');gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error('Shadow shader unavailable');this.shadowState.program=program;this.shadowState.sizeLoc=gl.getUniformLocation(program,'size');this.shadowState.matrixLoc=gl.getUniformLocation(program,'matrix');\n   gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,depth,0);gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);\n   if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Shadow framebuffer unavailable');\n  }catch{const state=this.shadowState;if(state.depth)gl.deleteTexture(state.depth);if(state.fbo)gl.deleteFramebuffer(state.fbo);this.shadowState={dirty:false,ready:false};}\n  finally{gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.bindTexture(gl.TEXTURE_2D,this.airTex);}\n  this.resizeObserver=new ResizeObserver"
    ],
    [
      "if(!m.survey||!enabled)",
      "const geo=m.survey||m.aerialReference;if(!geo||!enabled)"
    ],
    [
      "const [w,s,e,n]=m.survey.bounds",
      "const [w,s,e,n]=geo.bounds"
    ],
    [
      "mw=m.survey.mapWidth",
      "mw=geo.mapWidth"
    ],
    [
      "Luftbild aktiv · © LGL BW, DOP20 · dl-de/by-2-0. STL ohne Farbe.",
      "Orthofoto auf Dach und Gelände · © LGL BW, DOP20 · dl-de/by-2-0. Keine Fassadentextur; STL ohne Farbe."
    ],
    [
      "if(this.mesh!==mesh){this.upload(mesh,0);",
      "if(this.mesh!==mesh){if(this.shadowState)this.shadowState.dirty=true;this.upload(mesh,0);"
    ],
    [
      " view(mode){this.zoom=1;if(mode==='top'){this.pitch=1.569;",
      " buildShadow(){const gl=this.gl,s=this.shadowState,m=this.mesh;if(!s?.depth||!m||!s.dirty)return;\n  const size=Math.max(m.width,m.height),radius=Math.max(1,m.zmax/size+.5),target=[0,0,m.zmax/size*.5],dir=norm([-.8,-.5,1.7]),eye=target.map((v,i)=>v+dir[i]*(radius*3+1));\n  s.matrix=multiply(ortho(-radius,radius,-radius,radius,.1,radius*8+2),lookAt(eye,target,[0,0,1]));\n  gl.bindFramebuffer(gl.FRAMEBUFFER,s.fbo);gl.viewport(0,0,s.size,s.size);gl.clear(gl.DEPTH_BUFFER_BIT);gl.useProgram(s.program);gl.bindVertexArray(this.slots[0].vao);\n  gl.uniform1f(s.sizeLoc,size);gl.uniformMatrix4fv(s.matrixLoc,false,s.matrix);\n  // Avoid feedback: never sample the depth attachment while writing it.\n  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,null);\n  gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1,1);gl.drawElements(gl.TRIANGLES,this.slots[0].count,gl.UNSIGNED_INT,0);gl.disable(gl.POLYGON_OFFSET_FILL);\n  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.activeTexture(gl.TEXTURE0);s.ready=true;s.dirty=false;\n }\n view(mode){this.zoom=1;if(mode==='top'){this.pitch=1.569;"
    ],
    [
      "gl.viewport(0,0,this.canvas.width,this.canvas.height);",
      "this.buildShadow();gl.viewport(0,0,this.canvas.width,this.canvas.height);"
    ],
    [
      "gl.uniform3fv(this.paletteLoc,this.palette);",
      "gl.uniform3fv(this.paletteLoc,this.palette);gl.uniform1i(this.shadowLoc.enabled,this.shadowState.ready?1:0);if(this.shadowState.ready){gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,this.shadowState.depth);gl.uniform1i(this.shadowLoc.map,1);gl.uniform1f(this.shadowLoc.texel,1/this.shadowState.size);gl.uniformMatrix4fv(this.shadowLoc.matrix,false,this.shadowState.matrix);gl.activeTexture(gl.TEXTURE0);} "
    ]
  ],
  "server.mjs": [
    [
      "import http from 'node:http';",
      "import http from 'node:http';\nimport {serveOfficial} from './official-server.mjs';"
    ],
    [
      "https://api.3dbag.nl https://stac",
      "https://api.3dbag.nl https://owsproxy.lgl-bw.de https://stac"
    ],
    [
      " if(path==='/api/search'){",
      " if(path==='/api/official'){\n  if(throttleAPI(req,'official',12)){send(res,429,JSON.stringify({error:'Zu viele amtliche Abfragen.'}),'application/json',{'Retry-After':'60'});return;}\n  await serveOfficial(req,res,url,send);return;\n }\n if(path==='/api/search'){"
    ]
  ]
};
function rewrite(name,source,undo=false){
 const edits=rules[name];if(!edits)return source;
 const marker='\n/* relief-fidelity-1:'+name+' */\n';
 if(undo){if(!source.endsWith(marker))return source;source=source.slice(0,-marker.length);}
 else if(source.endsWith(marker))return source;
 for(const [oldText,newText]of (undo?[...edits].reverse():edits)){
  const from=undo?newText:oldText,to=undo?oldText:newText;
  if(source.split(from).length!==2)throw Error('Unbekannter Fidelity-Ausgangsstand: '+name);
  source=source.replace(from,to);
 }
 return undo?source:source+marker;
}
export function applyFidelity(files){const next={};for(const [name,source]of Object.entries(files))next[name]=rewrite(name,source);return Object.assign(files,next);}
export const unapplyFidelity=(name,source)=>rewrite(name,source,true);
