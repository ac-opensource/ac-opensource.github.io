#version 300 es
precision highp float;
uniform sampler2D image;
uniform vec2 texel;
uniform vec2 axis;
uniform bool collect;
out vec4 pixel;
void main() {
    vec2 uv=gl_FragCoord.xy*texel;
    vec3 energy;
    if(collect) {
        vec2 d=.25*texel;
        energy=(texture(image,uv+d).rgb+texture(image,uv-d).rgb+
            texture(image,uv+vec2(d.x,-d.y)).rgb+texture(image,uv+vec2(-d.x,d.y)).rgb)*.25;
        float brightness=.36*max(max(energy.r,energy.g),energy.b)+.64*dot(energy,vec3(.27,.64,.09));
        energy*=smoothstep(.59,.94,brightness);
    } else {
        energy=.227027*texture(image,uv).rgb;
        energy+=.316216*(texture(image,uv+1.384615*axis).rgb+texture(image,uv-1.384615*axis).rgb);
        energy+=.070270*(texture(image,uv+3.230769*axis).rgb+texture(image,uv-3.230769*axis).rgb);
    }
    pixel=vec4(energy,1.);
}
