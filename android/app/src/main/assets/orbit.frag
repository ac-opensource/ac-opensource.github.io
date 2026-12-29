#version 300 es
precision highp float;
uniform float gain;
uniform float selected;
uniform vec3 color;
in vec3 path;
out vec4 pixel;
void main() {
    float along=.5+.5*path.y;
    float light=.088+.061*path.z+.251*along*along;
    light+=selected*(.142+.46*pow(along,5.));
    float edge=exp(-path.x*path.x*(8.2-2.6*selected))+(.095+.16*selected)*(1.-abs(path.x));
    vec3 hue=mix(vec3(.44,.56,.75),color,.35+.56*along);
    pixel=vec4(hue*(light*edge*gain),0.);
}
