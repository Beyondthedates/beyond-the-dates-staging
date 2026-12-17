import { createClient } from 'npm:@supabase/supabase-js@2';
import jpeg from 'npm:jpeg-js@0.4.4';

const origin = 'https://beyondthedates.github.io';
const maxBytes = 10 * 1024 * 1024;
const cors = {
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-memorial-id',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Vary': 'Origin',
  'Cache-Control': 'no-store',
  'Content-Type': 'application/json'
};
const reply = (data: object, status = 200) => new Response(JSON.stringify(data), {status, headers: cors});
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, {headers: cors});
  if (req.method !== 'POST' || req.headers.get('origin') !== origin)
    return reply({ok:false, error:'Not allowed'}, 403);
  try {
    const url = Deno.env.get('SUPABASE_URL');
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (url !== 'https://onamwjlwahkppkdjfxtt.supabase.co' || !key)
      return reply({ok:false, error:'Staging only'}, 403);
    const admin = createClient(url, key, {auth:{persistSession:false, autoRefreshToken:false}});
    const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) return reply({ok:false, error:'Sign in required'}, 401);
    const {data:{user}, error:authError} = await admin.auth.getUser(token);
    if (authError || !user?.email_confirmed_at || user.is_anonymous)
      return reply({ok:false, error:'Verified account required'}, 401);
    const id = req.headers.get('x-memorial-id') || '';
    if (!uuid.test(id)) return reply({ok:false, error:'Invalid memorial'}, 400);
    const {data:m, error:memError} = await admin.from('memorials')
      .select('id,storage_plan_id,profile_photo_path,is_published')
      .eq('id',id).eq('owner_id',user.id).maybeSingle();
    if (memError) return reply({ok:false, error:'Memorial access unavailable'}, 503);
    if (!m) return reply({ok:false, error:'Memorial owner access required'}, 403);
    const path = `${m.id}/featured.jpg`;
    if (m.profile_photo_path && m.profile_photo_path !== path)
      return reply({ok:false, error:'Existing photo requires migration'}, 409);
    const {data:plan,error:planError} = await admin.from('storage_plans')
      .select('storage_limit_bytes').eq('id',m.storage_plan_id).single();
    if (planError || !plan || Number(plan.storage_limit_bytes) < maxBytes)
      return reply({ok:false, error:'Storage allowance unavailable'}, 409);
    // Gallery reservations retain 10 MiB of portrait capacity (including
    // any existing featured.jpg). This route writes only that fixed path.
    const bucket = admin.storage.from('memorial-media');
    if (req.headers.get('content-type')?.split(';')[0].trim() !== 'image/jpeg')
      return reply({ok:false, error:'Choose a JPEG photo'}, 415);
    if (Number(req.headers.get('content-length') || 0) > maxBytes)
      return reply({ok:false, error:'Photo exceeds 10 MB'}, 413);
    if (!req.body) return reply({ok:false, error:'Photo missing'}, 400);
    const reader = req.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return reply({ok:false, error:'Photo exceeds 10 MB'}, 413);
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {bytes.set(chunk,offset);offset += chunk.length;}
    if (size < 4 || bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255)
      return reply({ok:false, error:'Invalid JPEG photo'}, 415);
    let clean: Uint8Array;
    try {
      const decoded = jpeg.decode(bytes,{useTArray:true,maxResolutionInMP:4,maxMemoryUsageInMB:64,tolerantDecoding:false});
      if (!decoded.width || !decoded.height || decoded.width * decoded.height > 4000000)
        return reply({ok:false, error:'Photo dimensions too large'}, 413);
      // Re-encode pixels rather than store untrusted original or EXIF metadata.
      clean = jpeg.encode(decoded,85).data;
    } catch {return reply({ok:false,error:'Invalid or oversized JPEG photo'},415);}
    if (!clean.length || clean.length > maxBytes)
      return reply({ok:false,error:'Processed photo exceeds 10 MB'},413);
    // Check current ownership and the same grace window as gallery reservations.
    const anon = Deno.env.get('SUPABASE_ANON_KEY');
    if (!anon) return reply({ok:false,error:'Preservation check unavailable'},503);
    const owner = createClient(url,anon,{global:{headers:{Authorization:'Bearer '+token}},auth:{persistSession:false,autoRefreshToken:false}});
    const {data:allowed,error:checkError} = await owner.rpc('btd90_portrait_allowed',{mid:id});
    if (checkError) return reply({ok:false,error:'Preservation check unavailable'},503);
    if (allowed !== true) return reply({ok:false,error:'Upload unavailable. Check preservation in your Family Dashboard.'},403);
    const {error:uploadError} = await bucket.upload(path,clean,{contentType:'image/jpeg',upsert:true,cacheControl:'0'});
    if (uploadError) return reply({ok:false,error:'Photo storage failed'},503);
    const {data:updated,error:updateError} = await admin.from('memorials')
      .update({profile_photo_path:path,updated_at:new Date().toISOString()})
      .eq('id',m.id).eq('owner_id',user.id).select('id').maybeSingle();
    if (updateError || !updated)
      return reply({ok:false,error:'Photo saved to private storage but memorial link failed; retry'},503);
    return reply({ok:true,path});
  } catch {return reply({ok:false,error:'Unable to save photo'},500);}
});