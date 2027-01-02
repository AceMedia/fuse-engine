FuseEngine.plants = (() => {
// Metres, +Y up. Material slots stay in the caller's palette.
function plantParts({form='mushroom',seed=1,height=2,spread=1,lean=.23,segments=12,spots=7,variant=0}={}){
 const {sin,cos,PI}=Math,parts=[],type=variant,h=height/2
 if(!['flower','mushroom'].includes(form)||![seed,variant,segments,spots].every(Number.isSafeInteger)||segments<5||segments>64||variant<0||variant>4||spots<0||spots>48||![height,spread,lean].every(Number.isFinite)||height<=0||spread<=0)throw RangeError('Invalid plant recipe')
   const R=spread*[1.09,.66,1.17,.84,.91][type],H=[.79,1.23,.31,.58,.98][type],Y=[1.32,1.14,1.62,1.17,1.35][type]
   const bend=lean*sin(seed*7),n=segments
   function lathe(target,profile){
    const points=[],faces=[]
    for(const [j,[rad,height,flute=0]] of profile.entries())for(let k=0;k<n;k++){
     const a=2*PI*k/n,radius=rad*(1+flute*cos(a*5))
     points.push([h*(radius*cos(a)+bend*Math.min(1,height/Y)),h*(height+.07*flute*sin(a*3)),h*radius*sin(a)])
     if(j){const a=j*n+k,b=j*n+(k+1)%n;faces.push([a-n,a,b,b-n])}
    }
    parts.push({slot:target,v:points,f:faces})
   }
   if(form==='flower'){
    lathe(5,[[.12,-.14],[.055,Y]])
    lathe(6,[[.05,Y-.1],[R,Y+.15,.31],[.025,Y+.23]])
    return parts
   }
   lathe(5,[[.26,-.34],[.18,Y*.34],[.105,Y*.74],[.27,Y+.02]])
   lathe(6,[[.15,Y-.05],[R*.65,Y-.105],[R,Y]])
   lathe(type,[[R,Y,type===2?.16:0],[R*(type===1?.56:.92),Y+H*.46,type===2?.2:.025],[R*.54,Y+H*.84],[.012,Y+H]])
   if(type===3||type===4)lathe(type,[[.12,.67],[R*.63,.74],[.14,.92]])
   if(type===0||type===4)for(let j=0;j<spots;j++){
    const a=j*PI*2/spots,q=.093+.03*cos(3*j),x=bend+R*.74*cos(a),z=R*.74*sin(a),y=Y+H*.645
    const v=[[0,q,0],[q,0,0],[0,0,q],[-q,0,0],[0,0,-q],[0,-q,0]]
    parts.push({slot:5,v:v.map(([u,v,w])=>[(x+u)*h,(y+v)*h,(z+w)*h]),f:[[0,2,1],[0,3,2],[0,4,3],[0,1,4],[5,1,2],[5,2,3],[5,3,4],[5,4,1]]})
   }
   if(type===1||type===2)lathe(6,[[R*.83,Y+.09],[R*.94,Y+.125]])
 return parts
}
// Sink one rooted layer and grow its replacement. Reversing progress retraces the path.
function plantTransition(progress){
 const ramp=x=>{const t=Math.max(0,Math.min(1,x));return t*t*(3-2*t)}
 return [1-ramp(progress/.64),ramp((progress-.36)/.64)]
}
function plantPair(treeGrow,tree,plant){
 if(typeof treeGrow!=='function')throw TypeError('Provide a tree grower')
 const source=treeGrow(tree)
 return {tree:source,alternate:plantParts({height:source.recipe.height,seed:source.recipe.seed,...plant})}
}
return {plantParts,plantTransition,plantPair};})();
