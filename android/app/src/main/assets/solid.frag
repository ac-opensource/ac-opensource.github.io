#version 300 es
precision highp float;
precision highp sampler3D;
uniform highp int mode;
uniform sampler3D grain;
in vec4 lighted;
in vec3 mineral;
out vec4 pixel;
void main() {
    vec3 value=lighted.rgb;
    if(mode>=2){
        vec3 a=textureLod(grain,mineral*.137,0.).rgb;
        vec3 b=textureLod(grain,mineral*.673+a*.024,0.).rgb;
        float ridge=abs(a.r-.39)+.21*(b.r-.5);
        value*=.55+.65*smoothstep(.018,.19,ridge)+.43*(b.g-.5);
    }
    pixel=vec4(value,1.);
}
