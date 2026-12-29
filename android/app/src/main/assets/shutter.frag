#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D image;
uniform sampler2D rangeMap;
uniform sampler2D glow;
uniform vec2 texel;
uniform vec2 portion;
uniform vec4 frustum;
uniform mat3 axes;
uniform vec3 eye;
uniform vec4 previousLens;
uniform mat3 previousView;
uniform vec3 previousEye;
uniform float shutter;
uniform vec4 descent;
uniform vec2 summary;
uniform vec3 windowA,windowB,windowC,windowD;
uniform vec3 priorA,priorB,priorC,priorD;
out vec4 pixel;

vec2 film(vec2 uv) {
    return min(uv*portion,portion-.5*texel);
}
vec3 expose(vec2 uv,vec3 col) {
    float depth=texture(rangeMap,film(uv)).r;
    float inverseZ=depth>.99962 ? 0. : (1.0002-depth)/.020004;
    vec3 ray=vec3((2.*uv-1.-frustum.zw)/frustum.xy,1.);
    vec3 v=(axes*ray+(eye-previousEye)*inverseZ)*previousView;
    vec2 start=v.xy*previousLens.xy/max(.12,v.z)+previousLens.zw;
    vec2 streak=(start-(2.*uv-1.))*.5*shutter/texel;
    float px=length(streak);
    if(px<.85) return col;
    vec2 shift=streak*texel*min(.125,2.4/px);
    float total=1.;
    for(int i=-4;i<=4;i++) {
        if(i==0) continue;
        vec2 sampleAt=film(uv+shift*float(i));
        float sampleDepth=texture(rangeMap,sampleAt).r;
        float diff=abs(sampleDepth-depth);
        float transmission=1.-smoothstep(.00022,.001+inverseZ*.019,diff);
        float weight=(1.-.118*abs(float(i)))*transmission;
        col+=texture(image,sampleAt).rgb*weight;
        total+=weight;
    }
    return col/total;
}
float spill(float y,vec3 gap) {
    float broad=smoothstep(.062,.166,gap.y);
    float r=(y-gap.x)/(gap.y+.042*(1.-broad)+.006);
    return exp(-r*r*mix(1.31,2.25,broad))*gap.z*mix(.32,1.,broad);
}
float illuminate(float y,vec3 a,vec3 b,vec3 c,vec3 d) {
    return max(max(spill(y,a),spill(y,b)),max(spill(y,c),spill(y,d)));
}

void main() {
    vec2 uv=gl_FragCoord.xy*texel;
    vec3 col=texture(image,film(uv)).rgb;
    if(shutter>.0001) col=expose(uv,col);
    vec3 soft=texture(glow,uv).rgb;
    col+=soft*(1.-col)*.23;
    if(descent.x>.0){
        float y=1.-uv.y;
        float arc=(uv.x-.45);
        float level=y+(arc*arc*.055+arc*.022-.007);
        float light=illuminate(level,windowA,windowB,windowC,windowD);
        if(descent.y<1.) light=mix(illuminate(level,priorA,priorB,priorC,priorD),light,descent.y);
        float wide=smoothstep(1.24,1.65,descent.z);
        float side=smoothstep(.54,1.08,uv.x);
        light=max(light,wide*(1.-smoothstep(.15,.38,uv.x))*.88);
        float value=max(col.r,max(col.g,col.b));
        float gain=mix(.407,.583,side);
        float air=smoothstep(.059,.61,min(col.r,min(col.g,col.b)));
        float sun=smoothstep(.5,1.,value);
        light=min(1.,light*(.69+.31*max(air,sun*.64)));
        light*=.67+.33*light;
        light+=air*(.052+.074*descent.w)*(1.-light);
        float edge=summary.y;
        float clear=(1.-smoothstep(edge-.132,edge-.016,level))*summary.x;
        light=max(light,clear);
        light*=1.-wide*summary.x*smoothstep(.214,.33,uv.x)*.824;
        float shadow=1.-.36*smoothstep(.87,1.04,y);
        vec3 veil=vec3(.004,.009,.021)+col*gain*shadow/(.53+value*1.48);
        float sky=smoothstep(.025,.113,y);
        vec3 lit=mix(veil,col,light*sky);
        col=mix(col,lit,descent.x);
    }
    float grain=fract(52.98271*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    pixel=vec4(col+(grain-.5)/255.,1.);
}
