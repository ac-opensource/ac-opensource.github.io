#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 color;
uniform mat4 model;
uniform mat3 axes;
uniform vec3 eye;
uniform vec4 frustum;
uniform vec3 light;
uniform vec3 destination;
uniform int mode;
uniform float time;
uniform float travel;
out vec4 lighted;
out vec3 mineral;
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
void main() {
    mineral=position;
    vec3 p=position;
    vec3 n=normal;
    vec3 albedo=color.rgb;
    if(mode==0 || mode==3) {
        p=(model*vec4(position,1.)).xyz;
        n=normalize(mat3(model)*(mode==3 ? mix(normal,position,.38) : normal));
        if(mode==3) albedo*=vec3(.89,.734,.646);
    } else {
        float i=float(gl_InstanceID);
        float size;
        float speed=.019+mod(i,3.)*.009;
        vec3 origin;
        if(mode==1) {
            float a=i*2.39996+time*speed;
            float r=1.22+mod(i*31.,59.)/75.;
            vec3 belt=vec3(cos(a)*r,.036*sin(i*2.7),sin(a)*r);
            belt.yz=rot(.356)*belt.yz;
            belt.xy=rot(.335)*belt.xy;
            origin=model[3].xyz+belt;
            size=mod(i,11.)<.5 ? .018 : .003+.002*mod(i,4.);
            albedo*=vec3(1.12,1.,.84);
        } else {
            float a=i*3.431+sin(i*33.7);
            float offset=.37+mod(i*23.43,2.68);
            origin=destination*(.09+i*.01825)+vec3(offset*cos(a),offset*sin(a),0.);
            float s=fract(3.13*sin(19.2*i));
            size=(.012+.103*s*s*s)*smoothstep(.19,.65,length(origin-eye))*smoothstep(.05,.21,travel)*(1.-smoothstep(.71,.955,travel));
            vec3 squash=vec3(.75+.64*fract(i*.342),.48+.48*fract(i*.4747),.94);
            p*=squash;
            n=normalize(mix(normal,position,.42)/squash);
            mineral+=i;
            albedo*=mix(vec3(.64,.69,.81),vec3(1.12,.97,.84),fract(i*3.697));
        }
        mat2 roll=rot(i+time*.53);
        mat2 tumble=rot(i*3.6+time*.33);
        p.yz=roll*p.yz; n.yz=roll*n.yz;
        p.xz=tumble*p.xz; n.xz=tumble*n.xz;
        p=p*size+origin;
    }
    vec3 v=(p-eye)*axes;
    vec3 ray=normalize(eye-p);
    vec3 l=mode==3 ? normalize(vec3(.72,.62,-.038)) : normalize(light);
    if(mode==0) l=normalize(vec3(-.74,.87,-.98));
    float lambert=max(0.,dot(n,l));
    float fresnel=pow(max(0.,1.-abs(dot(n,ray))),3.);
    float spec=pow(max(dot(n,normalize(l+ray)),0.),28.);
    vec3 face=albedo*(.094+lambert*.93+.105*max(0.,n.y));
    face+=vec3(.37,.57,.87)*fresnel*.146+vec3(.97,.79,.49)*spec*.36;
    face+=max(0.,-n.y)*vec3(.021,.029,.064);
    if(mode==0) {
        vec3 fill=normalize(vec3(.87,-.27,.68));
        float metal=pow(max(dot(n,normalize(fill+ray)),0.),43.);
        float cool=max(dot(n,fill),0.);
        float edge=pow(1.-abs(dot(n,ray)),2.);
        face+=albedo*(.094+cool*vec3(.22,.34,.51));
        face+=vec3(.52,.7,.96)*metal*.57+vec3(1.,.67,.29)*edge*(lambert+.18)*.49;
        face+=vec3(.15,.21,.38)*pow(max(dot(n,ray),0.),11.)*.27;
    }
    lighted=vec4(mix(face,albedo*1.54,min(1.,color.a)),1.);
    gl_Position=vec4(v.xy*frustum.xy+frustum.zw*v.z,1.0004*v.z-.040008,v.z);
}
