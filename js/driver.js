// driver.js — Supabase-backed data driver. Same interface as demo.js.
window.SupaDriver = function (cfg) {
  const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
  const BUCKET = cfg.BUCKET;
  let currentProfile = null;

  async function profileOf(user) {
    if (!user) { currentProfile = null; return null; }
    const { data } = await sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
    currentProfile = data ? { id: user.id, email: user.email, name: data.full_name || '', role: data.role, status: data.status, gender: data.gender || '' } : { id: user.id, email: user.email, name: '', role: 'user', status: 'pending', gender: '' };
    return currentProfile;
  }

  return {
    async getSession() {
      const { data } = await sb.auth.getSession();
      if (!data.session) return null;
      return profileOf(data.session.user);
    },
    onAuthChange(cb) {
      sb.auth.onAuthStateChange(async (_e, session) => cb(session ? await profileOf(session.user) : null));
    },
    async signIn(email, password) {
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
      return profileOf(data.user);
    },
    async signUp(email, password, name, gender) {
      const { data, error } = await sb.auth.signUp({ email, password, options: { data: { full_name: name, gender: gender || '' } } });
      if (error) throw error;
      return data.user ? profileOf(data.user) : null;
    },
    async signOut() { await sb.auth.signOut(); },
    async setGender(g) {
      if (!currentProfile) return;
      const { error } = await sb.from('profiles').update({ gender: g }).eq('id', currentProfile.id);
      if (error) throw error;
      currentProfile.gender = g;
    },
    async resetPassword(email) {
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
      if (error) throw error;
    },

    async listUsers() {
      const { data, error } = await sb.from('profiles').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
    async setUserStatus(id, status) {
      const { error } = await sb.from('profiles').update({ status }).eq('id', id);
      if (error) throw error;
    },
    async setUserRole(id, role, permissions) {
      const { error } = await sb.from('profiles').update({ role, permissions: permissions || [] }).eq('id', id);
      if (error) throw error;
    },
    async setUserAccess(id, companyIds) {
      await sb.from('company_access').delete().eq('user_id', id);
      if (companyIds && companyIds.length) {
        const rows = companyIds.map((c) => ({ user_id: id, company_id: c }));
        const { error } = await sb.from('company_access').insert(rows);
        if (error) throw error;
      }
    },
    async getUserAccess(id) {
      const { data } = await sb.from('company_access').select('company_id').eq('user_id', id);
      return (data || []).map((r) => r.company_id);
    },

    async listCompanies() {
      const { data, error } = await sb.from('companies').select('*').order('created_at', { ascending: true });
      if (error) throw error;
      return data;
    },
    async addCompany(name) {
      const { data, error } = await sb.from('companies').insert({ name }).select().single();
      if (error) throw error;
      return data;
    },
    async renameCompany(id, name) {
      const { error } = await sb.from('companies').update({ name }).eq('id', id);
      if (error) throw error;
    },
    async deleteCompany(id) {
      const { error } = await sb.from('companies').delete().eq('id', id);
      if (error) throw error;
    },

    async listFiles(opts) {
      let q = sb.from('files').select('*').order('created_at', { ascending: false });
      if (opts && opts.companyId) q = q.eq('company_id', opts.companyId);
      if (opts && opts.section) q = q.eq('section', opts.section);
      if (opts && opts.trash) q = q.not('deleted_at', 'is', null);
      else q = q.is('deleted_at', null);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
    async uploadFile(file, rec) {
      // version control: same company+section+file_name continues the version chain
      let rootId = null, version = 1;
      try {
        const { data: prev } = await sb.from('files').select('id, root_id, version')
          .eq('company_id', rec.companyId).eq('section', rec.section).eq('file_name', rec.fileName)
          .order('version', { ascending: false }).limit(1);
        if (prev && prev.length) { rootId = prev[0].root_id || prev[0].id; version = (prev[0].version || 1) + 1; }
      } catch (e) { /* older schema without version columns */ }
      const safeName = rec.fileName.replace(/[\/\\]/g, '-');
      const path = `${rec.companyId}/${rec.section}/${Date.now()}_${safeName}`;
      const { error: upErr } = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type || 'application/octet-stream' });
      if (upErr) throw upErr;
      const row = {
        company_id: rec.companyId,
        section: rec.section,
        file_name: rec.fileName,
        storage_path: path,
        size_bytes: file.size,
        mime_type: file.type || '',
        year: rec.year || null,
        sha256: rec.sha256 || null,
        meta: rec.meta || {},
        importance: rec.importance || 'normal'
      };
      if (rootId) { row.root_id = rootId; row.version = version; }
      const { data, error } = await sb.from('files').insert(row).select().single();
      if (error) throw error;
      return data;
    },
    async listChat(limit) {
      const { data, error } = await sb.from('chat_messages').select('*').order('created_at', { ascending: false }).limit(limit || 60);
      if (error) throw error;
      return (data || []).reverse();
    },
    async sendChat(kind, body, audioPath) {
      const me = (await sb.auth.getUser()).data.user;
      const prof = await sb.from('profiles').select('full_name').eq('id', me.id).single();
      const row = { sender: me.id, sender_name: (prof.data && prof.data.full_name) || me.email || '', kind, body: body || '', audio_path: audioPath || null };
      const { data, error } = await sb.from('chat_messages').insert(row).select().single();
      if (error) throw error;
      return data;
    },
    subscribeChat(onMsg) {
      const ch = sb.channel('chat-live').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages' }, (payload) => onMsg(payload.new)).subscribe();
      return () => { try { sb.removeChannel(ch); } catch (e) { /* ignore */ } };
    },
    async uploadVoice(blob) {
      const path = `chat/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.webm`;
      const { error } = await sb.storage.from(BUCKET).upload(path, blob, { contentType: 'audio/webm' });
      if (error) throw error;
      return path;
    },
    // ---- voice calls: WebRTC mesh, table signaling (free STUN, no TURN) ----
    async startCall() {
      const me = (await sb.auth.getUser()).data.user;
      const { data, error } = await sb.from('calls').insert({ started_by: me.id }).select().single();
      if (error) throw error;
      return data;
    },
    async getCall(id) {
      const { data, error } = await sb.from('calls').select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      return data;
    },
    async getActiveCall() {
      const { data, error } = await sb.from('calls').select('*').eq('ended', false).order('started_at', { ascending: false }).limit(1);
      if (error) throw error;
      const c = data && data[0];
      if (!c) return null;
      if (Date.now() - new Date(c.started_at).getTime() > 30 * 60 * 1000) return null;
      return c;
    },
    async endCall(id) {
      const { error } = await sb.from('calls').update({ ended: true }).eq('id', id);
      if (error) throw error;
    },
    async joinCall(callId) {
      const me = (await sb.auth.getUser()).data.user;
      const { error } = await sb.from('call_participants').upsert({ call_id: callId, user_id: me.id });
      if (error) throw error;
    },
    async leaveCall(callId) {
      const me = (await sb.auth.getUser()).data.user;
      const { error } = await sb.from('call_participants').delete().eq('call_id', callId).eq('user_id', me.id);
      if (error) throw error;
    },
    async callParticipants(callId) {
      const { data, error } = await sb.from('call_participants').select('user_id').eq('call_id', callId);
      if (error) throw error;
      return data || [];
    },
    async sendSignal(callId, toUser, kind, payload) {
      const me = (await sb.auth.getUser()).data.user;
      const { error } = await sb.from('call_signals').insert({ call_id: callId, from_user: me.id, to_user: toUser, kind, payload });
      if (error) throw error;
    },
    async fetchSignals(callId, sinceId, meId) {
      const { data, error } = await sb.from('call_signals').select('*').eq('call_id', callId).eq('to_user', meId).gt('id', sinceId).order('id', { ascending: true }).limit(100);
      if (error) throw error;
      return data || [];
    },
    async listVersions(rootId) {
      const { data, error } = await sb.from('files').select('*').or(`id.eq.${rootId},root_id.eq.${rootId}`).order('version', { ascending: false });
      if (error) throw error;
      return data;
    },
    async fetchFileBlob(row) {
      const { data, error } = await sb.storage.from(BUCKET).download(row.storage_path);
      if (error) throw error;
      return data;
    },
    async getFileUrl(row) {
      const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(row.storage_path, 300);
      if (error) throw error;
      return data.signedUrl;
    },
    async setFileMeta(id, patch) {
      const { error } = await sb.from('files').update(patch).eq('id', id);
      if (error) throw error;
    },
    async trashFile(id) {
      const { error } = await sb.from('files').update({ deleted_at: new Date().toISOString() }).eq('id', id);
      if (error) throw error;
    },
    async restoreFile(id) {
      const { error } = await sb.from('files').update({ deleted_at: null }).eq('id', id);
      if (error) throw error;
    },
    async deleteFile(row) {
      await sb.storage.from(BUCKET).remove([row.storage_path]);
      const { error } = await sb.from('files').delete().eq('id', row.id);
      if (error) throw error;
    },

    async getNotes(companyId) {
      const { data } = await sb.from('notes').select('*').eq('company_id', companyId).maybeSingle();
      return data ? data.content : '';
    },
    async saveNotes(companyId, content) {
      const { error } = await sb.from('notes').upsert({ company_id: companyId, content, updated_at: new Date().toISOString() });
      if (error) throw error;
    },

    async logActivity(action, detail) {
      await sb.from('activity').insert({
        actor: currentProfile ? currentProfile.id : null,
        actor_name: currentProfile ? (currentProfile.name || currentProfile.email || '') : '',
        action, detail
      });
    },
    async activityFor(userId, limit) {
      const { data, error } = await sb.from('activity').select('*').eq('actor', userId).order('created_at', { ascending: false }).limit(limit || 50);
      if (error) throw error;
      return data;
    },
    async addEmployee(email, password, name) {
      // Secondary client with no session persistence so the admin's session is untouched.
      const tmp = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY,
        { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
      const { error } = await tmp.auth.signUp({ email, password, options: { data: { full_name: name } } });
      if (error) throw error;
      try { await tmp.auth.signOut(); } catch (e) { /* ignore */ }
    },
    async listActivity(limit) {
      const { data, error } = await sb.from('activity').select('*').order('created_at', { ascending: false }).limit(limit || 20);
      if (error) throw error;
      return data;
    },

    async listAppointments() {
      const { data, error } = await sb.from('appointments').select('*').order('appt_date', { ascending: true });
      if (error) throw error;
      return data;
    },
    async addAppointment(title, apptDate, note) {
      const { error } = await sb.from('appointments').insert({
        title, appt_date: apptDate, note: note || '',
        created_by: currentProfile ? currentProfile.id : null,
        created_by_name: currentProfile ? (currentProfile.name || currentProfile.email || '') : ''
      });
      if (error) throw error;
    },
    async updateAppointment(id, patch) {
      const { error } = await sb.from('appointments').update(patch).eq('id', id);
      if (error) throw error;
    },
    async deleteAppointment(id) {
      const { error } = await sb.from('appointments').delete().eq('id', id);
      if (error) throw error;
    },

    onFileEvents(cb) {
      return sb.channel('files-changes').on('postgres_changes', { event: '*', schema: 'public', table: 'files' }, cb).subscribe();
    }
  };
};
