#version 300 es
precision mediump float;
in vec2 line;
in vec3 light;
out vec4 pixel;
void main(){pixel=vec4(light*(1.-abs(line.x))*(1.-line.y),1.);}
