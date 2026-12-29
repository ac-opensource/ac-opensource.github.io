#version 300 es
precision highp float;
in vec2 uv;
in vec2 at;
uniform sampler2D sheet;
uniform vec4 panel;
uniform vec4 pressed;
out vec4 pixel;
void main(){
    vec4 ink=texture(sheet,uv);
    if(all(lessThan(abs(at-pressed.xy),pressed.zw))) ink.rgb*=vec3(1.,.81,.55);
    pixel=ink*panel.w;
}
