#version 300 es
precision mediump float;
in vec4 radiance;
in float lens;
out vec4 pixel;
void main(){
    vec2 uv=abs(2.*gl_PointCoord-1.);
    float d=dot(uv,uv);
    float light=.43*exp(-4.3*d)+.93*exp(-30.*d);
    light+=lens*max(0.,1.-d)*.44*(exp(-40.*uv.x)+exp(-43.*uv.y));
    pixel=vec4(radiance.rgb*light*radiance.a,1.);
}
