#version 300 es
precision highp float;
uniform vec4 frustum;
uniform mat3 axes;
uniform vec3 eye;
uniform vec4 previousLens;
uniform mat3 previousView;
uniform vec3 previousEye;
uniform vec3 destination;
uniform float speed;
uniform float exposure;
uniform vec2 pixels;
uniform int transfer;
out vec2 line;
out vec3 light;
float hash1(float p) {
    p=fract(p*.1031);
    p*=p+33.33;
    return fract(p*(p+p));
}
void main(){
    float id=float(gl_InstanceID);
    float angle=6.2831853*hash1(id+51.3);
    float u=hash1(id+3.1);
    float t=hash1(id+122.72);
    float radial=.24+u*u*6.6;
    vec3 point;
    if(transfer==1) {
        point=destination*t+vec3(radial*cos(angle),radial*sin(angle),3.52);
    } else {
        radial=.08+u*2.77;
        point=vec3(cos(angle)*radial,sin(angle)*radial,3.5-4.4*t);
    }
    vec3 v=(point-eye)*axes;
    vec3 prior=(point-previousEye)*previousView;
    vec2 here=v.xy*frustum.xy/max(v.z,.01)+frustum.zw;
    vec2 start=prior.xy*previousLens.xy/max(prior.z,.01)+previousLens.zw;
    vec2 motion=(start-here)*pixels*exposure;
    float lengthPx=length(motion);
    vec2 tangent=motion/max(lengthPx,.0001);
    vec2 side=vec2(tangent.y,-tangent.x);
    float end=(gl_VertexID==0 || gl_VertexID==3 || gl_VertexID==5) ? 0. : 1.;
    float edge=(gl_VertexID==0 || gl_VertexID==1 || gl_VertexID==3) ? -1. : 1.;
    float thickness=.45+hash1(id+8.)*1.17;
    vec2 projected=here+(side*edge*thickness+tangent*end*min(lengthPx,pixels.x*.34))/pixels;
    float brightness=(.4+hash1(id+31.4)*1.23)*speed;
    brightness*=smoothstep(.09,.41,v.z)*(1.-smoothstep(5.,15.,v.z));
    brightness*=smoothstep(0.,4.,lengthPx);
    line=vec2(edge,end);
    light=mix(vec3(.34,.59,1.),vec3(1.,.86,.7),hash1(id+10.82))*brightness;
    gl_Position=vec4(projected*v.z,1.0004*v.z-.040008,v.z);
}
