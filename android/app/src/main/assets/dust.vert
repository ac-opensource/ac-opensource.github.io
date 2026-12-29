#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec4 color;
layout(location=2) in vec2 shape;
uniform vec4 frustum;
uniform mat3 axes;
uniform vec3 eye;
uniform mat4 model;
uniform float time;
uniform float focal;
uniform float opacity;
uniform int layer;
out vec4 radiance;
out float lens;
void main() {
    vec3 pos = position;
    float size = shape.x;
    float phase = shape.y;
    float alpha = opacity;
    vec3 view;
    lens=0.;
    vec3 tint=color.rgb;
    if (layer == 0) {
        view = pos*axes;
        float blink=.78+.22*sin(time*(1.1+phase)+phase*23.);
        size *= blink;
        alpha *= blink;
        lens = step(.71,phase);
    } else {
        float a=time*(.018+.024*phase);
        float c=cos(a), s=sin(a);
        pos.xz=mat2(c,s,-s,c)*pos.xz;
        vec3 center=(model*vec4(pos,1.)).xyz;
        view=(center-eye)*axes;
        lens=step(.972,phase);
        alpha*=smoothstep(.065,.31,view.z)*(.87+.13*sin(time*2.+phase*771.));
    }
    float diameter=size*focal/max(.04,view.z);
    radiance=vec4(tint,alpha*color.a*min(1.,diameter*.55));
    gl_PointSize=clamp(diameter,1.4,104.);
    gl_Position=vec4(view.xy*frustum.xy+frustum.zw*view.z,1.0004*view.z-.040008,view.z);
}
