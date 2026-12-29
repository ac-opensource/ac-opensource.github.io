#version 300 es
precision highp float;
precision highp sampler3D;
precision highp sampler2D;
precision highp sampler2DArray;

uniform vec4 lens;
uniform mat3 axes;
uniform vec3 center;
uniform vec3 earthrise;
uniform bool front;
uniform int other;
uniform float mixTint;
uniform float glint;
float coverage;
uniform vec2 resolution;
uniform sampler3D grain;
uniform sampler2D earth;
uniform sampler2D altitude;
uniform sampler2D relief;
uniform sampler2D sky;
uniform sampler2D bandProfile;
uniform sampler2DArray maps;
const int world=GROUP;
uniform float time;
uniform float dive;
uniform float overlay;
uniform float chart;
uniform float worldScale;
uniform float opacity;
uniform vec3 sunlight;
uniform bool backdrop;
out vec4 pixel;

const float PI=3.14159265;
const vec3 ringN=vec3(-.308,.885,.349);
float sat(float x){return clamp(x,0.,1.);}
float sq(float x){return x*x;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
float field(vec3 p){return textureLod(grain,p*.015625,0.).r;}
vec3 wind(vec3 p){return textureLod(grain,p*.015625,0.).rgb-.5;}
const mat3 spin=mat3(0.,.80,.60,-.80,.36,-.48,-.60,-.48,.64);
float fb(vec3 p) {
    float a=field(p)*.52;
    p=spin*p*2.05; a+=field(p)*.255;
    p=spin*p*2.13; a+=field(p)*.13;
    p=spin*p*2.02; a+=field(p)*.067;
    return a+field(spin*p*2.1)*.036;
}
vec3 hue(int id) {
    if(id==0) return vec3(.93,.72,.50);
    if(id==1) return vec3(.98,.41,.25);
    if(id==2) return vec3(.19,.57,1.);
    if(id==3) return vec3(.65,.78,1.);
    return vec3(1.,.57,.168);
}
vec3 primary(int id) {
    if(id==0) return normalize(vec3(-.702,-.697,.129));
    if(id==1) return normalize(vec3(.72,.62,-.038));
    if(id==2) return normalize(vec3(-.81,.41,.12));
    if(id==3) return normalize(vec3(.88,.25,-.075));
    return normalize(vec3(-.80,.52,.19));
}

vec3 key(int id) {
    vec3 base=primary(id);
    if(chart<=.0 || id!=world || id==4) return base;
    return normalize(mix(base,sunlight,smoothstep(.01,.935,chart)));
}

vec2 lonLat(vec3 p) {
    return vec2(.5+atan(p.x,p.z)*.159154943,.5-asin(clamp(p.y,-1.,1.))*.318309886);
}
vec4 atlas(vec2 uv,float layer,float mip) {
    return textureLod(maps,vec3(uv,layer),mip);
}
vec3 space(vec3 v,vec3 tint) {
    vec3 p=vec3(v.xy,-v.z);
    p.xy=rot(.68)*p.xy;
    p.yz=rot(.375)*p.yz;
    p.xz=rot(.092)*p.xz;
    vec2 uv=lonLat(p);
    float stars=textureLod(sky,uv,0.).r;
    float mist=textureLod(sky,uv,2.1).r;
    vec3 color=mix(vec3(.164,.275,.484),tint*.48,.22);
    color=mix(color,vec3(.50,.47,.43),smoothstep(.15,.54,mist));
    return vec3(.006,.011,.022)+color*(.72*stars+.24*mist)+vec3(.62,.79,1.)*pow(stars,4.)*.37;
}
vec4 belt(float r,float mip) {
    float x=(r-1.116)/.902;
    vec4 sampleColor=textureLod(bandProfile,vec2(clamp(x,.001,.999),.5),mip);
    float fade=smoothstep(.018,.142,x)*(1.-smoothstep(.942,.989,x));
    vec3 albedo=sampleColor.rgb*vec3(1.60,1.53,1.39)+vec3(.16,.139,.112);
    return vec4(albedo,sampleColor.a*fade);
}
vec3 saturn(vec3 n,float light,float rim,float mip) {
    vec3 axis=n;
    axis.xy=rot(-.335)*axis.xy;
    axis.yz=rot(-.356)*axis.yz;
    float flow=sin(12.6*axis.y)+.38*sin(44.*axis.y);
    axis.xz=rot(.058*time+.067*sin(flow+.065*time))*axis.xz;
    vec2 uv=lonLat(axis);
    vec3 clouds=atlas(uv,0.,mip).rgb;
    float storm=fb(axis*vec3(11.,116.,11.));
    float band=sin(uv.y*142.+2.*storm);
    float wave=smoothstep(.34,.59,storm)*(1.-smoothstep(.60,.68,storm));
    vec3 layers=mix(vec3(.40,.215,.149),vec3(1.10,1.03,.86),smoothstep(.27,.97,clouds.g));
    layers=mix(layers,clouds*1.14,.44);
    layers*=.84+.238*storm+.043*band+.048*wave;
    layers*=mix(vec3(1.08,.87,.78),vec3(1.,1.02,1.05),smoothstep(.44,.83,clouds.g));
    float poles=smoothstep(.71,1.,abs(axis.y));
    layers=mix(layers,layers*vec3(.44,.65,.93),poles);
    vec3 l=key(0);
    vec3 pos=n-ringN*dot(n,ringN)*.092;
    float facing=dot(l,ringN);
    float d=-dot(pos,ringN)/(abs(facing)<.0001 ? .0001 : facing);
    if(d>0.) light*=1.-.95*belt(length(pos+d*l),2.53).a;
    float bounce=pow(1.-abs(dot(n,ringN)),2.8)*sat(-dot(n,l));
    vec3 penumbra=vec3(.006,.009,.021)+layers*vec3(.023,.032,.068);
    float haze=smoothstep(.27,.89,abs(axis.y));
    vec3 reflected=layers*mix(vec3(1.11,1.06,.96),vec3(.95,.99,1.03),haze);
    return mix(penumbra,reflected,light)+layers*.138*bounce+vec3(.119,.112,.098)*rim;
}
vec3 terrain(vec3 n,vec3 l,float lod) {
    vec3 weight=n*n;
    weight=weight*weight*weight;
    weight/=max(.0001,weight.x+weight.y+weight.z);
    vec3 coord=n*3.52;
    vec4 a=textureLod(relief,coord.zy+vec2(.052,.32),lod)-.5;
    vec4 b=textureLod(relief,coord.xz+vec2(.472,.153),lod)-.5;
    vec4 c=textureLod(relief,coord.xy,lod)-.5;
    vec3 tangent=l-n*dot(l,n);
    vec3 rise=vec3(dot(a.xy,tangent.zy),dot(b.xy,tangent.xz),dot(c.xy,tangent.xy));
    return vec3(-dot(weight,rise),dot(weight,vec3(a.b,b.b,c.b)),dot(weight,vec3(a.a,b.a,c.a)));
}

vec3 mars(vec3 n,float light,float mip,float lod) {
    vec3 p=n;
    p.xy=rot(.42)*p.xy;
    p.yz=rot(-.269)*p.yz;
    p.xz=rot(.79+.041*time)*p.xz;
    vec2 uv=lonLat(p);
    vec3 c=atlas(uv,1.,mip).rgb;
    vec3 grad=atlas(uv+vec2(.00088,.00142),1.,mip).rgb-c;
    float ridge=clamp(-grad.r*1.83,-.14,.20);
    float dust=fb(p*6.6+wind(p*9.)*.56);
    c=pow(c,vec3(1.12,1.34,1.39))*vec3(1.36,1.20,1.13);
    float grit=fb(p*139.+wind(p*35.)*1.8);
    c*=.849+grit*.302;
    if(lod<3. && dive>.32) {
        vec3 l=key(1);
        l.xy=rot(.42)*l.xy;
        l.yz=rot(-.269)*l.yz;
        l.xz=rot(.79+.041*time)*l.xz;
        vec3 layer=terrain(p,l,max(0.,lod-.36));
        float fade=(1.-smoothstep(1.1,3.,lod))*smoothstep(.32,.85,dive);
        c*=max(.45,1.+fade*(layer.x*1.07+layer.y*.45+layer.z*.77));
    }
    vec3 base=(c+ridge)*(.041+1.08*light);
    vec3 haze=p*vec3(31.,52.,31.);
    float veil=fb(haze+vec3(time*.15,.87,0.)+wind(p*17.)*.89);
    float storm=smoothstep(.54,.82,dust)*(.49+.45*veil+.11*grit);
    return base+vec3(.44,.235,.128)*storm*light+vec3(.019,.008,.007);
}
vec3 earthFrame(vec3 p) {
    p.xy=rot(.254)*p.xy;
    p.yz=rot(-.32)*p.yz;
    p.xz=rot(-1.57+.020*time)*p.xz;
    return p;
}
vec3 aurora(vec3 n,float altitude,float night) {
    if(altitude>.124 || night<.03 || dive<.4) return vec3(0.);
    vec3 p=earthFrame(n);
    float pole=abs(dot(p,normalize(vec3(.126,1.,-.182))));
    if(pole<.47 || pole>.998) return vec3(0.);
    vec3 drift=vec3(.128*time,0.,.036*time);
    vec3 arc=p*7.66+drift;
    float curtain=.784+.165*(fb(arc)-.44)+.024*sin(p.x*36.+.41*time);
    float latitude=pole-curtain+altitude*.156;
    float field=exp(-sq(latitude*18.))+.71*exp(-sq(latitude*62.));
    float flow=fb(p*vec3(148.,32.,152.)+drift*1.45+wind(arc)*.84);
    vec3 hue=mix(vec3(.027,.77,.45),vec3(.36,.11,.57),smoothstep(.048,.092,altitude));
    return hue*night*field*(.18+.66*flow)*exp(-sq((altitude-.031)*24.))*smoothstep(.4,.8,dive);
}

vec3 terra(vec3 n,vec3 rd,float face,float light,float night,float spec,float mip) {
    vec3 p=earthFrame(n);
    vec2 uv=lonLat(p);
    vec2 geo=textureLod(earth,uv,mip).rg;
    vec3 ground=atlas(uv,2.,mip).rgb;
    vec3 ocean=ground*vec3(.79,1.31,1.41)+vec3(.001,.031,.071);
    ocean+=spec*vec3(.92,.88,.72);
    ground=mix(ocean,ground*vec3(.98,1.06,1.01),geo.r);
    vec3 cloudN=(n-rd*(sqrt(face*face+.01304)-face))*.99354;
    vec2 drift=vec2(.00043*time+.013,0.);
    vec2 air=lonLat(earthFrame(cloudN))+drift;
    float cloud=atlas(air,2.,mip).a;
    float shadow=atlas(uv+drift+vec2(-.002,-.0023),2.,mip).a;
    float filaments=fb(cloudN*245.+wind(cloudN*46.)*6.);
    cloud=sat(cloud+cloud*(1.-cloud)*(filaments-.5)*1.71);
    vec3 reflected=mix(ground*(1.-.63*shadow),vec3(.91,.96,1.04),cloud);
    float towns=textureLod(earth,uv,2.31+mip).g;
    vec3 nightLights=vec3(1.54,1.006,.531)*(pow(geo.g,.78)*1.16+.55*towns)*(.96-.46*cloud)*night;
    vec3 emission=n-rd*(sqrt(face*face+.086)-face);
    nightLights+=aurora(normalize(emission),.042,night)*(.37+.47*(1.-face));
    float haze=pow(1.-face,2.)*(.13+.31*light);
    return reflected*(.044+1.06*light)+nightLights+vec3(.002,.011,.031)+haze*vec3(.17,.31,.53);
}
float elevation(vec2 uv,float mip) {
    return textureLod(altitude,uv,mip).r*20.4-10.;
}
vec3 moon(vec3 n,vec3 l,float light,float mip,float fineLod) {
    mat2 pole=rot(-.29);
    mat2 roll=rot(.04+.017*time);
    n.xy=pole*n.xy;
    n.xz=roll*n.xz;
    vec2 uv=lonLat(n);
    float value=atlas(uv,1.,mip).a;
    float albedo=clamp((value-.29)*1.58+.36,.065,1.08)*(.858+fb(n*218.)*.29);
    float direct=light;
    if(mip<2.85) {
        l.xy=pole*l.xy;
        l.xz=roll*l.xz;
        float mu=dot(n,l);
        float cosLat=max(.095,length(n.xz));
        vec3 east=vec3(n.z,0.,-n.x)/cosLat;
        vec3 north=cross(n,east);
        vec2 sun=vec2(dot(l,east),dot(l,north));
        float lod=max(0.,mip-.48);
        float width=exp2(lod);
        vec2 sampleStep=width*vec2(1./1440.,-1./720.);
        vec2 dx=vec2(sampleStep.x,0.);
        vec2 dy=vec2(0.,sampleStep.y);
        float run=7.58*width;
        float h=elevation(uv,lod);
        vec2 slope=vec2((elevation(uv+dx,lod)-elevation(uv-dx,lod))/cosLat,
            elevation(uv+dy,lod)-elevation(uv-dy,lod))*(.5/run);
        vec2 rise=1.83*slope;
        float detail=0.;
        if(fineLod<3. && dive>.31) {
            vec3 fine=terrain(n,l,max(0.,fineLod));
            float fade=(1.-smoothstep(1.15,3.,fineLod))*smoothstep(.31,.92,dive);
            detail=fine.x*fade*1.37;
            albedo*=max(.41,1.+(fine.y*.73+.417*fine.z)*fade);
        }
        float lit=(mu-dot(sun,rise)+detail)*inversesqrt(1.+dot(rise,rise)+detail*detail);
        float mask=smoothstep(-.048,.021,mu);
        if(mu>-.048 && mu<.54) {
            vec2 ray=sampleStep*sun/vec2(cosLat,1.);
            float angle=(elevation(uv+ray,lod)-h)/run;
            angle=max(angle,(elevation(uv+ray*2.5,lod)-h)/(2.5*run)-.004);
            angle=max(angle,(elevation(uv+ray*5.,lod+.23)-h)/(5.*run)-.01);
            angle=max(angle,(elevation(uv+ray*9.,lod+.63)-h)/(9.*run)-.019);
            mask*=mix(smoothstep(-.067,.03,mu-angle*1.5),1.,smoothstep(.31,.54,mu));
        }
        direct=mix(pow(sat(lit),.69)*mask,light,smoothstep(1.55,2.85,mip));
    }
    vec3 indirect=vec3(.065,.084,.132)*(.82+.24*albedo);
    return albedo*(indirect+vec3(1.04,1.01,.98)*direct);
}
vec3 sun(vec3 n,float face,float mip) {
    vec3 p=n;
    p.xz=rot(-.039*time)*p.xz;
    vec3 drift=wind(p*7.9+vec3(0,.11*time,0));
    float convection=fb(p*35.+drift*2.3);
    float flux=atlas(lonLat(p+.024*drift),0.,mip).a;
    float cells=fb(p*159.-drift);
    float flame=.90*flux+.29*convection+.18*cells+.1*face;
    vec3 hot=mix(vec3(.65,.063,.016),vec3(1.34,.52,.035),smoothstep(.19,.68,flame));
    vec3 burning=mix(hot,vec3(1.48,1.12,.55),smoothstep(.55,1.18,flame));
    return burning+chart*vec3(.119,.19,.194)*smoothstep(.31,1.,face);
}

vec3 surface(int id,vec3 n,vec3 rd,float mip,float lod) {
    vec3 l=key(id);
    vec3 normal=id==0 ? normalize(n+ringN*dot(n,ringN)*.1013) : n;
    float day=dot(normal,l);
    float face=sat(-dot(normal,rd));
    float light=pow(sat(.5*(day+sqrt(day*day+.016))),.78);
    float rim=pow(1.-face,3.5);
    float night=1.-smoothstep(-.254,.08,day);
    float glint=pow(max(0.,dot(normalize(l-rd),n)),96.);
    vec3 albedo;
#if GROUP == 0
    if(id==3) {
        vec3 q=vec3(-n.x,n.y,n.z);
        q.xy=rot(-.29)*q.xy;
        q.xz=rot(.04+.017*time)*q.xz;
        float ice=clamp((atlas(lonLat(q),1.,mip).a-.29)*1.58+.36,.065,1.08);
        return ice*(vec3(.06,.076,.118)+vec3(1.04,1.01,.98)*pow(sat(dot(n,key(0))),.79));
    }
    albedo=saturn(n,light,rim,mip);
#elif GROUP == 1
    albedo=mars(n,light,mip,lod);
#elif GROUP == 2 || GROUP == 3
    #if GROUP == 3
    if(id==3) return moon(n,l,light,mip,lod);
    #endif
    albedo=terra(n,rd,face,light,night,glint,mip);
#else
    return sun(n,face,mip);
#endif
    vec3 atm=hue(id);
    float density=id==2 ? 1.02 : id==1 ? .71 : .213;
    albedo+=atm*(.095+light)*(.84*rim+.28*sq(1.-face))*density;
    albedo+=vec3(.95,.93,.89)*rim*rim*light*density;
    albedo+=atm*sq(1.-abs(day))*.046;
    return albedo;
}

vec3 airGlow(vec3 normal,vec3 c,vec3 rd,float r,int id) {
    vec3 unitV=normal/r;
    float edge=r-1.;
    float keylight=sat(dot(unitV,key(id))*1.01+.13);
    vec3 light=hue(id);
    float intensity=id==2 ? 1.38 : id==1 ? .79 : id==0 ? .46 : .065;
    vec3 glow=light*(.21*exp(-edge*8.2)+.045*exp(-edge*2.1))*(.1+keylight);
#if GROUP == 4
    if(id==4) {
        vec3 q=unitV*8.6;
        q.xy=rot(-time*.035)*q.xy;
        float plume=fb(q+edge*1.7-time*.14);
        float fire=fb(q*10.+plume*2.1+edge-time*.22);
        float reach=.025+pow(plume,3.)*.65+.044*fire;
        vec3 corona=vec3(1.,.267,.033)*(.30+plume)*exp(-edge*2.5);
        corona+=mix(vec3(1.,.17,.016),vec3(1.5,1.17,.45),fire)*exp(-edge/reach)*1.62;
        float flare=abs(sin(atan(normal.y,normal.x)*6.+time*.08)+.048*fire);
        return corona+vec3(1.,.32,.035)*exp(-86.*abs(flare*.28-edge))*smoothstep(.58,.78,plume);
    }
#endif
    glow+=light*exp(-edge*36.)*(.062+keylight*.62)+
        vec3(.63,.85,1.)*exp(-edge*137.)*keylight*.53;
#if GROUP == 2 || GROUP == 3
    if(id==2) glow+=aurora(unitV,edge,1.-smoothstep(.02,.41,keylight));
#endif
    return glow*intensity;
}
void sphere(vec3 rd,vec3 c,float radius,int id,inout vec3 col,inout float depth) {
    vec3 v=rd;
    vec3 offset=c;
    float stretch=1.;
#if GROUP == 0
    if(id==0) {
        v+=ringN*dot(rd,ringN)*.1013;
        offset+=ringN*dot(c,ringN)*.1013;
        stretch=inversesqrt(dot(v,v));
        v*=stretch;
    }
#endif
    float t=dot(v,offset);
    if(t<=0.) return;
    vec3 normal=(v*t-offset)/radius;
    float r2=dot(normal,normal);
    if(r2>13.) return;
    if(r2>=1. && t*stretch<depth)
        col+=airGlow(normal,c,rd,sqrt(r2),id);
    float aa=clamp(chart*t*1.35/(lens.z*radius),.00001,.28);
    if(r2<1.+aa) {
        float face=sqrt(max(0.,1.-r2));
        float d=(t-face*radius)*stretch;
        if(d<depth && d>.02) {
            vec3 n=normalize(normal-face*v);
            float mip=clamp(log2(348.*d/(lens.z*radius))-.36+.84*pow(1.-face,4.),0.,7.);
            float fill=1.-smoothstep(1.-aa,1.+aa,r2);
            vec3 body=surface(id,n,rd,mip,log2(1802.*d/(lens.z*radius))+.93*pow(1.-face,5.));
            col=mix(col,body,fill);
            depth=d;
            coverage=mix(coverage,1.,fill);
        }
    }
#if GROUP == 0
    if(id==0) {
        float d=dot(c,ringN)/dot(rd,ringN);
        if(d>.026 && d<depth) {
            vec3 p=d*rd-c;
            float r=length(p);
            if(r>1.14 && r<2.04) {
                vec3 l=key(0);
                vec3 slope=p/r;
                slope-=ringN*dot(slope,rd)/dot(rd,ringN);
                float footprint=length(slope)*d*1680./lens.z;
                vec4 material=belt(r,clamp(log2(footprint),.65,5.4+chart*1.52));
                if(chart>.38 && footprint>32.) {
                    float span=footprint*.000188;
                    material=.5*material+.25*(belt(r-span,5.87)+belt(r+span,5.87));
                }
                float opacity=material.a;
                float along=min(dot(p,l),0.);
                float shade=smoothstep(.969,1.021,length(p-l*along));
                vec3 tone=material.rgb;
                tone*=.056+shade*.886;
                tone+=vec3(.032,.049,.084);
                float weight=sat(opacity*.984)*smoothstep(.04,.31,d);
                col=mix(col,tone,weight);
                coverage=mix(coverage,1.,weight);
                if(opacity>.68 || (front && weight>.003)) depth=d;
            }
        }
    }
#endif
}
void systemAt(vec3 rd,vec3 c,int id,inout vec3 col,inout float depth) {
    sphere(rd,c,1.,id,col,depth);
#if GROUP == 3
    if(other!=2 && chart<.25) sphere(rd,c+earthrise,(.25+.105*smoothstep(.63,1.,dive))*(1.-smoothstep(0.,.25,chart)),2,col,depth);
#endif
#if GROUP == 0
    if(id==0 && chart<.28) {
        float az=.38*sin(time*.075);
        sphere(rd,c+vec3(-1.32+az,1.54-az*.35,-.95),.109*(1.-smoothstep(0.,.28,chart)),3,col,depth);
    }
#endif
#if GROUP == 4
    if(id==4 && chart<.96) {
        vec3 moon=c+vec3(.049+.032*sin(.062*time),-.019,1.76)+vec3(2.32,-.47,0.)*smoothstep(.0,.69,chart);
        float t=dot(rd,moon);
        vec3 occ=t*rd-moon;
        float r=length(occ);
        float feather=max(.00006,.78*t/lens.z);
        if(t>0. && r<.462+feather) {
            float chord=sqrt(max(0.,.213444-r*r));
            float hit=t-chord;
            if(hit>.02 && hit<depth) {
                vec3 n=(occ-rd*chord)/.462;
                n.xy=rot(.272)*n.xy;
                float maria=atlas(lonLat(n),1.,clamp(log2(hit*749./lens.z),0.,5.)).a;
                float limb=sat(r/.462);
                vec3 fill=vec3(.018,.026,.044)*maria*(.52+limb*limb);
                vec3 scatter=vec3(.224,.058,.017)*pow(limb,23.)+vec3(.57,.196,.031)*pow(limb,138.);
                float penumbra=(1.-smoothstep(.462-feather,.462+feather,r))*(1.-smoothstep(.53,.96,chart));
                coverage=mix(coverage,1.,penumbra);
                col=mix(col,fill+scatter,penumbra);
                if(penumbra>.48) depth=hit;
            }
        }
    }
#endif
}
vec3 flare(vec3 c,int id,float strength) {
    vec3 p=c*axes;
    if(p.z<1.15 || p.z>11. || id==4) return vec3(0.);
    vec2 sun=normalize((key(id)*axes).xy);
    float peak=1.-smoothstep(.12,.71,abs(dot(normalize(c),key(id))));
    vec2 origin=(p.xy+sun)*lens.z/p.z;
    vec2 q=(gl_FragCoord.xy-lens.xy-origin)/lens.w;
    float dist=length(q);
    float gleam=.0017/(.0021+dist)+.12*exp(-25.*dist)+.46*exp(-96.*dist);
    float dash=.15*exp(-abs(q.y)*352.)*exp(-abs(q.x)*7.);
    vec3 light=mix(hue(id),vec3(1.),.46);
    return strength*(light*gleam+light*vec3(.61,.79,1.)*dash)*peak;
}

void main() {
    vec2 frag=gl_FragCoord.xy;
    vec3 ray=normalize(vec3(frag-lens.xy,lens.z));
    vec3 rd=axes*ray;
    coverage=front ? 0. : 1.;
    vec3 col=front ? vec3(0.) : space(rd,mix(hue(world),hue(other),mixTint));
    float depth=200.;
    if(!backdrop) systemAt(rd,center,world,col,depth);
    if(glint>.001) col+=flare(center,world,glint);
    vec2 uv=frag/resolution;
    float vignette=1.-.477*dot(uv-.5,uv-.5);
    float dark=smoothstep(.05,.34,uv.y)*(1.-smoothstep(.81,1.08,uv.y));
    col*=vignette*mix(1.,.125+.875*dark,overlay);
    col*=1.-dive*.68*smoothstep(.874,1.,uv.y);
    gl_FragDepth=sat(1.0002-.020004/(depth*ray.z*worldScale));
    pixel=vec4(col,coverage)*opacity;
}
