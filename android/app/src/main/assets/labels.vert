#version 300 es
precision highp float;
uniform vec4 panel;
out vec2 uv;
out vec2 at;
void main(){
    float boundary=panel.x;
    float gap=panel.y;
    bool lower=gl_InstanceID==1;
    float right=gl_VertexID==1 || gl_VertexID==2 || gl_VertexID==4 ? 1. : 0.;
    float bottom=gl_VertexID==2 || gl_VertexID==4 || gl_VertexID==5 ? 1. : 0.;
    float y=lower ? mix(boundary+gap,1.,bottom) : mix(0.,boundary,bottom);
    at=vec2(right,y);
    uv=vec2(right,(lower ? y-gap : y)/(1.-gap));
    if(lower) y+=panel.z;
    gl_Position=vec4(2.*right-1.,1.-2.*y,0.,1.);
}
