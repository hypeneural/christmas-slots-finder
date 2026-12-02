function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);}

function decode(s){return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi,(all,k)=>{if(k[0]==="#"){const n=k[1].toLowerCase()==="x"?parseInt(k.slice(2),16):Number(k.slice(1));return n>0&&n<=0x10ffff?String.fromCodePoint(n):all;}return ({amp:"&",lt:"<",gt:">",quot:'"',apos:"'"})[k.toLowerCase()]??all;});}

function utf8Bytes(s){let n=0;for(const c of s){const cp=c.codePointAt(0);n+=cp<128?1:cp<2048?2:cp<65536?3:4;}return n;}

function metadata(route,cfg){
  if(!Object.hasOwn(cfg.routes,route)||!/^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*)?$/.test(route))throw Error("Unknown route "+route);
  if(!/^https:\/\/[a-z0-9.-]+$/.test(cfg.origin)||!cfg.siteName?.trim()||!/^([a-z]{2})_([A-Z]{2})$/.test(cfg.locale))throw Error("Invalid site configuration");
  const d={...cfg.defaults,...cfg.routes[route]};
  for(const key of ["title","description","imageAlt"])if(typeof d[key]!=="string"||!d[key].trim()||d[key]!==d[key].trim()||/[\u0000-\u001f\u007f]/.test(d[key]))throw Error("Invalid "+key);
  if([...d.title].length>55||[...d.description].length>80)throw Error("Copy budget: "+route);
  if(!/^\/og\/(?:[a-z0-9-]+\/)*[a-z0-9-]+-[a-f0-9]{8}\.jpg$/.test(d.image)||!Number.isInteger(d.width)||!Number.isInteger(d.height)||d.width<300||d.height<1||d.width/d.height>4)throw Error("Invalid image: "+route);
  return {...d,url:cfg.origin+route,imageUrl:cfg.origin+d.image};
}

function validateConfig(cfg){
  const routes=Object.keys(cfg.routes);if(!routes.includes("/"))throw Error("Missing general route");
  const all=routes.map(r=>metadata(r,cfg));for(const field of ["title","description","url"])if(new Set(all.map(d=>d[field])).size!==all.length)throw Error("Duplicate "+field);
  const images=new Map();for(const d of all){const old=images.get(d.image);if(old&&(old.width!==d.width||old.height!==d.height))throw Error("Conflicting image dimensions");images.set(d.image,d);}return {routes,images};
}

function expected(route,cfg){const d=metadata(route,cfg);return {title:d.title+" - "+cfg.siteName,canonical:d.url,properties:{"og:title":d.title,"og:description":d.description,"og:url":d.url,"og:type":"website","og:image":d.imageUrl,"og:image:secure_url":d.imageUrl,"og:image:type":"image/jpeg","og:image:width":String(d.width),"og:image:height":String(d.height),"og:image:alt":d.imageAlt,"og:site_name":cfg.siteName,"og:locale":cfg.locale},names:{description:d.description,"twitter:card":"summary_large_image","twitter:title":d.title,"twitter:description":d.description,"twitter:url":d.url,"twitter:image":d.imageUrl,"twitter:image:alt":d.imageAlt}};}

function attributes(tag){
  const a=Object.create(null),body=tag.replace(/^<[\w:-]+\s*/,"").replace(/\/?>$/,"");
  for(const m of body.matchAll(/([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)){const k=m[1].toLowerCase();if(Object.hasOwn(a,k))throw Error("Duplicate attribute "+k);a[k]=decode(m[2]??m[3]??m[4]??"");}return a;
}

function htmlHead(html){const m=/<head\b[^>]*>[\s\S]*?<\/head\s*>/i.exec(html);if(!m)throw Error("Missing head");const end=utf8Bytes(html.slice(0,m.index+m[0].length));if(end>=300000)throw Error("Head exceeds Meta byte budget");return {head:m[0],end};}

function renderPage(html,route,cfg){
  const e=expected(route,cfg),tag=(a,k,v)=>`<meta ${a}="${esc(k)}" content="${esc(v)}" />`;
  const business={"@context":"https://schema.org","@type":"LocalBusiness",name:cfg.siteName,url:cfg.origin+"/",address:{"@type":"PostalAddress",addressLocality:"Tijucas",addressRegion:"SC",addressCountry:"BR"}};
  const block=["<!-- social-preview:start -->",`<title>${esc(e.title)}</title>`,tag("name","description",e.names.description),`<link rel="canonical" href="${esc(e.canonical)}" />`,...Object.entries(e.properties).map(([k,v])=>tag("property",k,v)),...Object.entries(e.names).filter(([k])=>k!=="description").map(([k,v])=>tag("name",k,v)),`<script type="application/ld+json">${JSON.stringify(business).replace(/</g,"\\u003c")}</script>`,"<!-- social-preview:end -->"].join("\n    ");
  const normalized=html.replace(/\r\n/g,"\n"),{head}=htmlHead(normalized);
  const marker=/<!-- social-preview:start -->[\s\S]*?<!-- social-preview:end -->/g;
  const matches=[...head.matchAll(marker)];
  if(matches.length===1)return normalized.replace(head,()=>head.replace(marker,()=>block));
  if(matches.length>1||head.includes("social-preview:start")||head.includes("social-preview:end"))throw Error("Invalid social preview markers");
  let clean=head.replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi,"").replace(/<meta\b[^>]*>/gi,t=>{const a=attributes(t),key=(a.property??a.name??"").toLowerCase();return /^(?:og:|twitter:|whatsapp:)/.test(key)||key==="description"?"":t;}).replace(/<link\b[^>]*>/gi,t=>(attributes(t).rel??"").toLowerCase()==="canonical"?"":t).replace(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi,t=>/"@type"\s*:\s*"LocalBusiness"/.test(t)?"":t).replace(/<!--\s*(?:Meta Tags Open Graph[^]*?|Twitter Card|WhatsApp Specific Meta Tags|Structured Data \(JSON-LD\)|Meta Tags Comuns)\s*-->/gi,"").replace(/^[ \t]*\n/gm,"");
  let inserted=false;clean=clean.replace(/<meta\b[^>]*>/gi,t=>{if(!inserted&&Object.hasOwn(attributes(t),"charset")){inserted=true;return t+"\n    "+block;}return t;});
  if(!inserted)throw Error("Missing charset");return normalized.replace(head,()=>clean);
}

function validatePage(html,route,cfg){
  const e=expected(route,cfg),{head,end}=htmlHead(html);
  const clean=head.replace(/<!--[\s\S]*?-->/g,"").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,"");
  const tags=[...clean.matchAll(/<(?:meta|link)\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)].map(m=>attributes(m[0]));
  for(const [attribute,fields] of [["property",e.properties],["name",e.names]])for(const [k,v] of Object.entries(fields)){const found=tags.filter(a=>(a.property??a.name??"").toLowerCase()===k);if(found.length!==1||found[0][attribute]?.toLowerCase()!==k||found[0].content!==v)throw Error(route+" invalid "+k);}
  const titles=[...clean.matchAll(/<title\b[^>]*>([\s\S]*?)<\/title>/gi)],canon=tags.filter(a=>a.rel?.toLowerCase()==="canonical");
  if(titles.length!==1||decode(titles[0][1])!==e.title||canon.length!==1||canon[0].href!==e.canonical)throw Error("Invalid title/canonical");
  if(tags.some(a=>/^whatsapp:/i.test(a.name??a.property??"")))throw Error("Legacy WhatsApp tag");
  const index=tags.findIndex(a=>a.property==="og:image"),keys=Object.keys(e.properties).filter(k=>k.startsWith("og:image:"));
  if(keys.some((k,i)=>tags[index+i+1]?.property!==k))throw Error("Image metadata order");
  return {...metadata(route,cfg),headBytes:end};
}

function jpegDimensions(b){if(b[0]!==255||b[1]!==216||b[b.length-2]!==255||b[b.length-1]!==217)throw Error("Not complete JPEG");for(let i=2;i<b.length-9;){if(b[i++]!==255)break;while(b[i]===255)i++;const m=b[i++];if(m===0xda||m===0xd9)break;const n=b[i]*256+b[i+1];if(n<2||i+n>b.length)break;if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(m)&&n>=8)return {width:b[i+5]*256+b[i+6],height:b[i+3]*256+b[i+4]};i+=n;}throw Error("JPEG dimensions missing");}

function validateImage(bytes,d){const dims=jpegDimensions(bytes);if(bytes.length>=300000||dims.width!==d.width||dims.height!==d.height)throw Error("Invalid image budget/dimensions "+d.image);return {...dims,bytes:bytes.length};}

function renderApache(template,cfg){const {routes}=validateConfig(cfg);const normalized=template.replace(/\r\n/g,"\n");const block=["# social-preview:routes:start",...routes.filter(r=>r!=="/").map(r=>`RewriteRule ^${r.slice(1)}/?$ _pages/${r.slice(1)}.html [L]`),"# social-preview:routes:end"].join("\n");if(!normalized.includes("# social-preview:routes:start")||!normalized.includes("# social-preview:routes:end"))throw Error("Missing Apache markers");return normalized.replace(/# social-preview:routes:start[\s\S]*?# social-preview:routes:end/,()=>block);}

export { metadata,validateConfig,renderPage,validatePage,jpegDimensions,validateImage,renderApache,utf8Bytes };
