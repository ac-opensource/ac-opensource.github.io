#version 300 es
precision highp float;
uniform vec4 frustum;
uniform mat3 axes;
uniform vec3 eye;
uniform vec3 u;
uniform vec3 v;
uniform vec3 origin;
uniform float scale;
uniform float phase;
uniform vec2 pixels;
uniform float lineWidth;
out vec3 path;
const float stepAngle=6.283185307/172.;
vec3 project(float a) {
    vec3 p=(origin+u*cos(a)+v*sin(a))*scale;
    vec3 view=(p-eye)*axes;
    return vec3(view.xy*frustum.xy/max(.02,view.z)+frustum.zw,view.z);
}
void main() {
    int corner=gl_VertexID%6;
    bool second=corner==1 || corner==2 || corner==4;
    float side=corner==0 || corner==1 || corner==3 ? -1. : 1.;
    float a=float(gl_VertexID/6+(second ? 1 : 0))*stepAngle;
    vec3 here=project(a);
    vec2 delta=(project(a+stepAngle).xy-project(a-stepAngle).xy)*pixels;
    vec2 normal=vec2(-delta.y,delta.x)/max(.0001,length(delta));
    vec2 p=here.xy+side*normal*lineWidth/pixels;
    gl_Position=vec4(p*here.z,1.0004*here.z-.040008,here.z);
    path=vec3(side,cos(a-phase),sin(a));
}
