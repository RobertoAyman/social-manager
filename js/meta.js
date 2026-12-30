    // ====== Meta Graph API V5 Accurate Ads Manager Engine ======
    async function safeFetchJson(url) {
      try { const res = await fetch(url); return await res.json(); }
      catch (e) { return { error: { message: e.message } }; }
    }
    function parseIsoMs(iso) {
      if (!iso) return NaN;
      const s = String(iso).trim().replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
      const ms = Date.parse(s);
      return isNaN(ms) ? NaN : ms;
    }
    function tsToLocalDate(d) {
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    function isoToLocalDate(iso) {
      if (!iso) return '';
      const ms = parseIsoMs(iso);
      if (!isNaN(ms)) return tsToLocalDate(new Date(ms));
      const m = String(iso).trim().match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
      return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '';
    }
    async function fetchAllPageTokens(masterToken) {
      const tokens = {};
      let nextUrl = `https://graph.facebook.com/v21.0/me/accounts?fields=id,access_token&limit=100&access_token=${encodeURIComponent(masterToken)}`;
      for (let p = 0; p < 5 && nextUrl; p++) {
        const resp = await safeFetchJson(nextUrl);
        if (isTokenExpiredError(resp)) return { tokenExpired: true, tokens };
        if (resp && Array.isArray(resp.data)) {
          resp.data.forEach(pg => { if (pg && pg.id && pg.access_token) tokens[String(pg.id)] = pg.access_token; });
        }
        nextUrl = (resp && resp.paging && resp.paging.next) ? resp.paging.next : '';
      }
      return { tokenExpired: false, tokens };
    }
    function isPublishedReelItem(item, storyIdSet) {
      if (!item) return false;
      if (item.published === false || item.is_published === false) return false;
      if (item.scheduled_publish_time) return false;
      if (storyIdSet && item.id && storyIdSet[String(item.id)]) return false;
      const pl = String(item.permalink_url || '').toLowerCase();
      if (pl && (pl.indexOf('/stories/') >= 0 || pl.indexOf('/ads/') >= 0)) return false;
      const st = item.status;
      if (st && typeof st === 'object') {
        const vs = String(st.video_status || '').toLowerCase();
        if (vs && vs !== 'ready') return false;
        const pp = st.publishing_phase;
        if (pp && typeof pp === 'object') {
          const pStatus = String(pp.publish_status || '').toLowerCase();
          if (pStatus && pStatus !== 'published') return false;
          const phStatus = String(pp.status || '').toLowerCase();
          if (phStatus && phStatus !== 'complete') return false;
        }
      }
      const hasReelPermalink = Boolean(pl && (pl.indexOf('/reel/') >= 0 || pl.indexOf('/reels/') >= 0));
      if (pl && !hasReelPermalink && pl.indexOf('/videos/') < 0) return false;
      if (item.published === true) return true;
      if (st && st.publishing_phase && String(st.publishing_phase.publish_status || '').toLowerCase() === 'published') return true;
      if (hasReelPermalink && st && String(st.video_status || '').toLowerCase() === 'ready') return true;
      return false;
    }

    function pickLatestPostDate(resp, nowMs, opts) {
      opts = opts || {};
      let maxMs = 0, maxDate = '';
      if (!resp || resp.error || !Array.isArray(resp.data)) return { ms: 0, date: '' };
      resp.data.forEach(item => {
        if (!item) return;
        if (item.is_published === false || item.published === false) return;
        if (item.scheduled_publish_time) return;
        const pl = String(item.permalink_url || '').toLowerCase();
        if (pl && pl.indexOf('/stories/') >= 0) return;
        if (opts.onlyFromId && (!item.from || String(item.from.id) !== String(opts.onlyFromId))) return;
        if (opts.reelMode && !isPublishedReelItem(item, opts.storyIdSet)) return;
        const rawTime = item.created_time || '';
        if (!rawTime) return;
        const ms = parseIsoMs(rawTime);
        if (!isNaN(ms) && ms > nowMs + 3600000) return;
        const dt = isoToLocalDate(rawTime);
        if (!dt) return;
        if (dt > maxDate || (dt === maxDate && !isNaN(ms) && ms > maxMs)) {
          maxDate = dt;
          maxMs = isNaN(ms) ? 0 : ms;
        }
      });
      return { ms: maxMs, date: maxDate };
    }
    function pickNewestEngagementPost(resp, nowMs) {
      if (!resp || resp.error || !Array.isArray(resp.data) || !resp.data.length) return null;
      let best = null, bestMs = -1;
      resp.data.forEach(p => {
        if (!p) return;
        const ms = parseIsoMs(p.created_time || '');
        if (!isNaN(ms) && ms > nowMs + 3600000) return;
        const score = isNaN(ms) ? 0 : ms;
        if (!best || score > bestMs) { best = p; bestMs = score; }
      });
      return best;
    }
    function isTokenExpiredError(resp) {
      if (!resp || !resp.error) return false;
      const code = Number(resp.error.code), sub = Number(resp.error.error_subcode), msg = String(resp.error.message || '');
      if (code === 190 || sub === 463 || sub === 467) return true;
      return /session has expired|expired|invalid oauth|error validating access token/i.test(msg);
    }
    function mapAdAccountStatus(code) {
      const m = { 1:'نشط', 2:'معطّل (DISABLED)', 3:'رصيد غير مسدّد (UNSETTLED)', 7:'قيد المراجعة', 8:'تسوية معلّقة', 9:'فترة سماح للدفع', 100:'جاري الإغلاق', 101:'مغلق' };
      return m[code] || ('حالة: ' + code);
    }
    function mapDisableReason(code) {
      const m = { 0:'', 1:'مخالفة سياسات الإعلانات', 2:'تقييد عنوان IP', 3:'فشل الدفع / مشكلة في البطاقة', 4:'حساب مغلق', 5:'مراجعة سياسات مستمرة', 6:'مخالفة شروط الخدمة', 7:'مراجعة أمان مؤقتة', 8:'طلب إعادة تفعيل', 9:'حساب غير نشط' };
      return m[code] || '';
    }
    function detectCampaignGoal(objective, adsets) {
      const activeSets = (adsets || []).filter(a => a.effective_status === 'ACTIVE');
      const pool = activeSets.length ? activeSets : (adsets || []);
      let optGoal = '', destType = '';
      if (pool.length) {
        const gc = {}, dc = {};
        pool.forEach(a => {
          if (a.optimization_goal) gc[a.optimization_goal] = (gc[a.optimization_goal] || 0) + 1;
          if (a.destination_type) dc[a.destination_type] = (dc[a.destination_type] || 0) + 1;
        });
        optGoal = String(Object.keys(gc).sort((a, b) => gc[b] - gc[a])[0] || '').toUpperCase();
        destType = String(Object.keys(dc).sort((a, b) => dc[b] - dc[a])[0] || '').toUpperCase();
      }
      const obj = String(objective || '').toUpperCase();

      if (optGoal === 'CONVERSATIONS' || optGoal === 'REPLIES' || destType === 'MESSENGER' || destType === 'WHATSAPP' || destType === 'INSTAGRAM_DIRECT' || obj === 'MESSAGES') {
        let lbl = 'رسالة', goalAr = 'رسائل';
        if (destType === 'WHATSAPP') { lbl = 'رسالة واتساب'; goalAr = 'رسائل واتساب'; }
        else if (destType === 'INSTAGRAM_DIRECT') { lbl = 'رسالة IG'; goalAr = 'رسائل إنستجرام'; }
        else if (destType === 'MESSENGER') { lbl = 'رسالة ماسنجر'; goalAr = 'رسائل ماسنجر'; }
        return { key:'CONVERSATIONS', goalAr, resultLabel:lbl, actionKeys:['onsite_conversion.messaging_conversation_started_7d','messaging_conversation_started_7d','onsite_conversion.total_messaging_connection','onsite_conversion.messaging_first_reply'], perThousand:false, isAwareness:false };
      }
      if (optGoal === 'POST_ENGAGEMENT' || obj === 'POST_ENGAGEMENT') return { key:'POST_ENGAGEMENT', goalAr:'تفاعل على البوست', resultLabel:'تفاعل', actionKeys:['post_engagement','page_engagement'], perThousand:false, isAwareness:false };
      if (optGoal === 'PAGE_LIKES') return { key:'PAGE_LIKES', goalAr:'إعجاب بالصفحة', resultLabel:'إعجاب', actionKeys:['like','page_engagement'], perThousand:false, isAwareness:false };
      if (optGoal === 'THRUPLAY' || optGoal === 'TWO_SECOND_CONTINUOUS_VIDEO_VIEWS' || obj === 'VIDEO_VIEWS') return { key:'THRUPLAY', goalAr:'مشاهدات فيديو (ThruPlay)', resultLabel:'مشاهدة', actionKeys:['video_thruplay_watched_actions','video_view'], useThruplayField:(optGoal==='THRUPLAY'), perThousand:false, isAwareness:false };
      if (optGoal === 'LEAD_GENERATION' || optGoal === 'QUALITY_LEAD' || obj === 'OUTCOME_LEADS' || obj === 'LEAD_GENERATION') return { key:'LEAD_GENERATION', goalAr:'عملاء محتملين (Leads)', resultLabel:'ليد', actionKeys:['lead','onsite_conversion.lead_grouped','offsite_conversion.fb_pixel_lead'], perThousand:false, isAwareness:false };
      if (optGoal === 'OFFSITE_CONVERSIONS' || optGoal === 'VALUE' || obj === 'OUTCOME_SALES' || obj === 'CONVERSIONS' || obj === 'PRODUCT_CATALOG_SALES') return { key:'SALES', goalAr:'مبيعات / تحويلات', resultLabel:'شراء', actionKeys:['omni_purchase','purchase','offsite_conversion.fb_pixel_purchase','onsite_web_purchase','lead','offsite_conversion.fb_pixel_lead'], perThousand:false, isAwareness:false };
      if (optGoal === 'LANDING_PAGE_VIEWS') return { key:'LANDING_PAGE_VIEWS', goalAr:'زيارات صفحة', resultLabel:'زيارة', actionKeys:['landing_page_view','omni_landing_page_view','link_click'], perThousand:false, isAwareness:false };
      if (optGoal === 'LINK_CLICKS' || obj === 'LINK_CLICKS' || obj === 'OUTCOME_TRAFFIC') return { key:'LINK_CLICKS', goalAr:'زيارات / نقرات رابط', resultLabel:'نقرة', actionKeys:['link_click','landing_page_view'], perThousand:false, isAwareness:false };
      if (optGoal === 'VISIT_INSTAGRAM_PROFILE' || optGoal === 'PROFILE_VISIT') return { key:'PROFILE_VISIT', goalAr:'زيارات البروفايل', resultLabel:'زيارة بروفايل', actionKeys:['ig_profile_visit','link_click'], perThousand:false, isAwareness:false };
      if (optGoal === 'IMPRESSIONS') return { key:'IMPRESSIONS', goalAr:'ظهور (CPM)', resultLabel:'ظهور', actionKeys:[], perThousand:true, useImpressions:true, isAwareness:true };
      if (optGoal === 'REACH' || optGoal === 'AD_RECALL_LIFT' || obj === 'OUTCOME_AWARENESS' || obj === 'REACH' || obj === 'BRAND_AWARENESS') return { key:'REACH', goalAr:'وصول / وعي', resultLabel:'وصول', actionKeys:[], perThousand:true, useImpressions:false, isAwareness:true };
      return { key:'POST_ENGAGEMENT', goalAr:'تفاعل / رسائل', resultLabel:'تفاعل', actionKeys:['post_engagement','onsite_conversion.messaging_conversation_started_7d','page_engagement','link_click'], perThousand:false, isAwareness:false };
    }
    function parseAccountSummaryInsight(row) {
      if (!row) return { spend:0, reach:0, impressions:0, frequency:0, ctr:0, cpm:0 };
      return { spend:Math.round((Number(row.spend)||0)*100)/100, reach:Number(row.reach)||0, impressions:Number(row.impressions)||0, frequency:Math.round((Number(row.frequency)||0)*100)/100, ctr:Math.round((Number(row.ctr)||0)*100)/100, cpm:Math.round((Number(row.cpm)||0)*100)/100 };
    }
    function parseCampaignInsight(row, goalSpec) {
      const empty = { spend:0, reach:0, impressions:0, frequency:0, ctr:0, results:0, resultLabel:goalSpec.resultLabel, cpr:0, perThousand:Boolean(goalSpec.perThousand), isAwareness:Boolean(goalSpec.isAwareness), hookRate:0, holdRate:0, avgWatchSec:0 };
      if (!row) return empty;
      const spend = Math.round((Number(row.spend)||0)*100)/100, reach = Number(row.reach)||0, impressions = Number(row.impressions)||0, frequency = Math.round((Number(row.frequency)||0)*100)/100, ctr = Math.round((Number(row.ctr)||0)*100)/100, cpm = Math.round((Number(row.cpm)||0)*100)/100;
      const sumActArr = (arr) => Array.isArray(arr) ? arr.reduce((accS, v) => accS + (Number(v && v.value) || 0), 0) : 0;
      const actMap = {}, cpaMap = {};
      if (Array.isArray(row.actions)) row.actions.forEach(a => { actMap[a.action_type] = Number(a.value) || 0; });
      if (Array.isArray(row.cost_per_action_type)) row.cost_per_action_type.forEach(a => { cpaMap[a.action_type] = Number(a.value) || 0; });
      const views3s = Number(actMap['video_view'] || 0) || sumActArr(row.video_play_actions);
      const thruPlays = sumActArr(row.video_thruplay_watched_actions) || sumActArr(row.video_p75_watched_actions) || sumActArr(row.video_p50_watched_actions);
      const hookRate = (impressions >= 100 && views3s > 0) ? Math.min(100, Math.round((views3s / impressions) * 1000) / 10) : 0;
      const holdRate = (views3s >= 30 && thruPlays > 0) ? Math.min(100, Math.round((thruPlays / views3s) * 1000) / 10) : 0;
      const avgWatchSec = Math.round(sumActArr(row.video_avg_time_watched_actions) * 10) / 10;
      if (goalSpec.perThousand) {
        const resCount = goalSpec.useImpressions ? impressions : reach;
        const cpr = resCount > 0 ? (goalSpec.useImpressions && cpm > 0 ? cpm : Math.round(((spend / resCount) * 1000) * 100) / 100) : 0;
        return { spend, reach, impressions, frequency, ctr, results:resCount, resultLabel:goalSpec.resultLabel, cpr, perThousand:true, isAwareness:true, hookRate, holdRate, avgWatchSec };
      }

      let results = 0, matchedKey = '', label = goalSpec.resultLabel;
      if (goalSpec.useThruplayField && Array.isArray(row.video_thruplay_watched_actions) && row.video_thruplay_watched_actions.length) {
        let tp = 0; row.video_thruplay_watched_actions.forEach(v => { tp += Number(v.value) || 0; });
        if (tp > 0) { results = Math.round(tp); matchedKey = 'video_thruplay_watched_actions'; }
      }
      if (results === 0 && Array.isArray(goalSpec.actionKeys)) {
        for (let i = 0; i < goalSpec.actionKeys.length; i++) {
          const k = goalSpec.actionKeys[i];
          if (actMap[k] > 0) {
            results = Math.round(actMap[k]); matchedKey = k;
            if (goalSpec.key === 'SALES' && k.includes('lead')) label = 'ليد';
            break;
          }
        }
      }
      let cpr = 0;
      if (matchedKey && cpaMap[matchedKey] > 0) cpr = Math.round(cpaMap[matchedKey] * 100) / 100;
      else if (results > 0) cpr = Math.round((spend / results) * 100) / 100;
      return { spend, reach, impressions, frequency, ctr, results, resultLabel:label, cpr, perThousand:false, isAwareness:false, hookRate, holdRate, avgWatchSec };
    }
    function extractAdIssueReason(ad) {
      if (Array.isArray(ad.issues_info) && ad.issues_info.length > 0) return ad.issues_info[0].error_summary || ad.issues_info[0].error_message || '';
      if (ad.ad_review_feedback && ad.ad_review_feedback.global) {
        const vals = Object.values(ad.ad_review_feedback.global).filter(Boolean);
        if (vals.length) return String(vals[0]).slice(0, 120);
      }
      return '';
    }

    async function syncOneAccountCore(acc, pageTokens, masterToken, nowTime, burnThreshold) {
      const out = { syncedPage:0, liveStory:0, igSynced:0, adsSynced:0, fundsFound:0, fundsBalance:null, fundsCurrency:'', latestPub:'', latestPubSource:'', alertsCount:0, matDeducted:0, tokenExpired:false, postError:'' };
      const patch = {};

      const tp = isTrackPosts(acc), ts = isTrackStories(acc), td = isTrackAds(acc);
      if (acc.pageId) {
        let tk = pageTokens[acc.pageId] || '';
        if (!tk && (tp || ts)) {
          const directPg = await safeFetchJson(`https://graph.facebook.com/v21.0/${encodeURIComponent(acc.pageId)}?fields=access_token&access_token=${encodeURIComponent(masterToken)}`);
          if (isTokenExpiredError(directPg)) { out.tokenExpired = true; return out; }
          if (directPg && directPg.access_token) { tk = directPg.access_token; pageTokens[acc.pageId] = tk; }
          else { tk = masterToken; }
        }
        if (!tk) tk = masterToken;
        const encTk = encodeURIComponent(tk), encPid = encodeURIComponent(acc.pageId);
        const nowMs = Date.now();

        const reqDefs = [
          { key: 'info', url: `https://graph.facebook.com/v21.0/${encPid}?fields=followers_count,fan_count,instagram_business_account{id,username,followers_count}&access_token=${encTk}` },
          { key: 'pic', url: `https://graph.facebook.com/v21.0/${encPid}/picture?type=large&redirect=false&access_token=${encTk}` }
        ];
        if (tp) {
          reqDefs.push(
            { key: 'pubPosts', url: `https://graph.facebook.com/v21.0/${encPid}/published_posts?fields=id,created_time,is_published&limit=15&access_token=${encTk}` },
            { key: 'postsClean', url: `https://graph.facebook.com/v21.0/${encPid}/posts?fields=id,created_time,is_published&limit=15&access_token=${encTk}` },
            { key: 'feed', url: `https://graph.facebook.com/v21.0/${encPid}/feed?fields=id,created_time,is_published,from{id}&limit=15&access_token=${encTk}` },
            { key: 'reels', url: `https://graph.facebook.com/v21.0/${encPid}/video_reels?fields=id,created_time,permalink_url,published,status,scheduled_publish_time&limit=15&access_token=${encTk}` },
            { key: 'eng', url: `https://graph.facebook.com/v21.0/${encPid}/posts?fields=id,created_time,likes.summary(true),comments.summary(true),shares&limit=5&access_token=${encTk}` },
            { key: 'sched', url: `https://graph.facebook.com/v21.0/${encPid}/scheduled_posts?fields=scheduled_publish_time&limit=50&access_token=${encTk}` }
          );
        }
        if (ts) {
          reqDefs.push(
            { key: 'stories', url: `https://graph.facebook.com/v21.0/${encPid}/stories?fields=id,creation_time&limit=25&access_token=${encTk}` }
          );
        }

        const respsArr = await Promise.all(reqDefs.map(d => safeFetchJson(d.url)));
        if (respsArr.some(isTokenExpiredError)) { out.tokenExpired = true; return out; }
        const rm = {};
        reqDefs.forEach((d, idx) => { rm[d.key] = respsArr[idx]; });

        if (rm.pic && rm.pic.data && rm.pic.data.url) patch.profile_pic = rm.pic.data.url;
        if (rm.info && !rm.info.error) {
          const flw = rm.info.followers_count !== undefined ? rm.info.followers_count : rm.info.fan_count;
          if (flw !== undefined) patch.fb_followers = Number(flw) || 0;
        }

        if (tp) {
          let pubPostsJ = rm.pubPosts || {}, postsCleanJ = rm.postsClean || {}, feedJ = rm.feed || {};
          let reelsJ = rm.reels || {};
          const engJ = rm.eng || {}, schedJ = rm.sched || {};

          const storyIdSet = {};
          if (rm.stories && !rm.stories.error && Array.isArray(rm.stories.data)) {
            rm.stories.data.forEach(st => { if (st && st.id) storyIdSet[String(st.id)] = true; });
          }

          if (pubPostsJ && pubPostsJ.error && Number(pubPostsJ.error.code) === 100) {
            const fbPub = await safeFetchJson(`https://graph.facebook.com/v21.0/${encPid}/published_posts?fields=id,created_time&limit=15&access_token=${encTk}`);
            if (isTokenExpiredError(fbPub)) { out.tokenExpired = true; return out; }
            if (fbPub && !fbPub.error) pubPostsJ = fbPub;
          }
          if (postsCleanJ && postsCleanJ.error && Number(postsCleanJ.error.code) === 100) {
            const fbPosts = await safeFetchJson(`https://graph.facebook.com/v21.0/${encPid}/posts?fields=id,created_time&limit=15&access_token=${encTk}`);
            if (isTokenExpiredError(fbPosts)) { out.tokenExpired = true; return out; }
            if (fbPosts && !fbPosts.error) postsCleanJ = fbPosts;
          }
          if (reelsJ && reelsJ.error && Number(reelsJ.error.code) === 100) {
            const fbReels = await safeFetchJson(`https://graph.facebook.com/v21.0/${encPid}/video_reels?fields=id,created_time,permalink_url,status&limit=15&access_token=${encTk}`);
            if (isTokenExpiredError(fbReels)) { out.tokenExpired = true; return out; }
            if (fbReels && !fbReels.error) reelsJ = fbReels;
          }

          // V13.0: Rely strictly on timeline published posts + verified public /video_reels (exclude /videos completely)
          const dPubPosts = pickLatestPostDate(pubPostsJ, nowMs).date;
          const dPosts = pickLatestPostDate(postsCleanJ, nowMs).date;
          const dFeed = pickLatestPostDate(feedJ, nowMs, { onlyFromId: acc.pageId }).date;
          const dReels = pickLatestPostDate(reelsJ, nowMs, { reelMode: true, storyIdSet }).date;

          const candList = [
            { date: dPubPosts, src: 'منشور' },
            { date: dPosts, src: 'منشور' },
            { date: dFeed, src: 'منشور' },
            { date: dReels, src: 'ريل' }
          ].filter(x => Boolean(x.date));

          const regularFound = Boolean(dPubPosts || dPosts || dFeed);
          if (!regularFound && !dReels) {
            const photosJ = await safeFetchJson(`https://graph.facebook.com/v21.0/${encPid}/photos?type=uploaded&fields=id,created_time&limit=10&access_token=${encTk}`);
            if (isTokenExpiredError(photosJ)) { out.tokenExpired = true; return out; }
            const phDate = pickLatestPostDate(photosJ, nowMs).date;
            if (phDate) candList.push({ date: phDate, src: 'صورة' });
          }

          if (pubPostsJ.error && postsCleanJ.error && feedJ.error) {
            const eMsg = (pubPostsJ.error.message || postsCleanJ.error.message || feedJ.error.message || '').slice(0, 90);
            out.postError = `${acc.name}: ${eMsg}`;
          }

          let latestPub = '', latestPubSource = '';
          candList.forEach(c => {
            if (c.date && (!latestPub || c.date > latestPub)) {
              latestPub = c.date;
              latestPubSource = c.src;
            }
          });

          const engPost = pickNewestEngagementPost(engJ, nowMs);
          if (engPost) {
            patch.last_post_likes = (engPost.likes && engPost.likes.summary && engPost.likes.summary.total_count) ? Number(engPost.likes.summary.total_count) : 0;
            patch.last_post_comments = (engPost.comments && engPost.comments.summary && engPost.comments.summary.total_count) ? Number(engPost.comments.summary.total_count) : 0;
            patch.last_post_shares = (engPost.shares && engPost.shares.count) ? Number(engPost.shares.count) : 0;
          }

          if (latestPub) {
            // V13.0: Sync reflects real published date from Meta (auto-corrects false future/today dates)
            if (latestPub !== acc.lastPublish) {
              patch.last_publish = latestPub;
            }
            out.syncedPage = 1;
            out.latestPub = latestPub;
            out.latestPubSource = latestPubSource;
            if (acc.lastPublish && latestPub > acc.lastPublish && acc.materialLeft > 0) {
              patch.material_left = Math.max(0, acc.materialLeft - 1);
              out.matDeducted = 1;
            }
          }
          if (!schedJ.error && Array.isArray(schedJ.data)) {
            patch.scheduled_posts_count = schedJ.data.length;
            let maxTs = 0;
            schedJ.data.forEach(sp => { const ts = Number(sp.scheduled_publish_time) || 0; if (ts > maxTs) maxTs = ts; });
            patch.scheduled_until = maxTs > 0 ? tsToLocalDate(new Date(maxTs * 1000)) : null;
          }
        }

        if (ts && rm.stories && !rm.stories.error && Array.isArray(rm.stories.data)) {
          const cnt = rm.stories.data.length;
          patch.fb_live_stories_count = cnt; patch.fb_story_checked_at = nowTime;
          if (cnt > 0) {
            out.liveStory = 1;
            if (acc.stories !== 'متوقف' && (!acc.storyScheduledUntil || acc.storyScheduledUntil < APP_DATA.today)) {
              patch.stories_status = 'تم النشر اليوم'; patch.story_scheduled_until = APP_DATA.today;
            }
          }
        }

        if (rm.info && rm.info.instagram_business_account && rm.info.instagram_business_account.id && (tp || ts)) {
          const ig = rm.info.instagram_business_account;
          patch.ig_id = String(ig.id);
          if (ig.username) patch.ig_username = ig.username;
          if (ig.followers_count !== undefined) patch.ig_followers = Number(ig.followers_count) || 0;
          const igDefs = [];
          if (ts) igDefs.push({ key: 'igStories', url: `https://graph.facebook.com/v21.0/${encodeURIComponent(ig.id)}/stories?fields=id,timestamp&limit=25&access_token=${encTk}` });
          if (tp) igDefs.push({ key: 'igMedia', url: `https://graph.facebook.com/v21.0/${encodeURIComponent(ig.id)}/media?fields=timestamp&limit=5&access_token=${encTk}` });
          if (igDefs.length) {
            const igResps = await Promise.all(igDefs.map(d => safeFetchJson(d.url)));
            const irm = {};
            igDefs.forEach((d, idx) => { irm[d.key] = igResps[idx]; });
            if (irm.igStories && !irm.igStories.error && Array.isArray(irm.igStories.data)) patch.ig_live_stories_count = irm.igStories.data.length;
            if (irm.igMedia && !irm.igMedia.error && Array.isArray(irm.igMedia.data)) {
              let igMax = '';
              irm.igMedia.data.forEach(m => {
                const dt = m && m.timestamp ? isoToLocalDate(m.timestamp) : '';
                if (dt && (!igMax || dt > igMax)) igMax = dt;
              });
              if (igMax) patch.ig_last_publish = igMax;
            }
          }
          out.igSynced = 1;
        }
      }

      if (acc.adAccountId && td) {
        const actId = acc.adAccountId.startsWith('act_') ? acc.adAccountId : ('act_' + acc.adAccountId);
        const encAct = encodeURIComponent(actId), encMaster = encodeURIComponent(masterToken);
        const insFields = 'spend,reach,impressions,frequency,ctr,cpm,actions,cost_per_action_type,video_thruplay_watched_actions,video_play_actions,video_p25_watched_actions,video_p50_watched_actions,video_p75_watched_actions,video_p95_watched_actions,video_avg_time_watched_actions';
        const campFields = encodeURIComponent(
          'id,name,objective,effective_status,daily_budget,lifetime_budget,start_time,stop_time,' +
          'adsets.limit(20){id,effective_status,optimization_goal,destination_type,daily_budget,lifetime_budget,start_time,end_time,learning_stage_info}'
        );
        const adLevelFields = encodeURIComponent(
          'id,name,campaign_id,effective_status,creative{thumbnail_url},' +
          `insights.date_preset(today).as(insights_today){${insFields}},` +
          `insights.date_preset(last_7d).as(insights_7d){${insFields}},` +
          `insights.date_preset(this_month).as(insights_month){${insFields}}`
        );
        const campStatuses = encodeURIComponent('["ACTIVE","IN_PROCESS","WITH_ISSUES","PENDING_REVIEW"]');
        const adStatuses = encodeURIComponent('["ACTIVE","DISAPPROVED","WITH_ISSUES"]');
        const badAdStatuses = encodeURIComponent('["DISAPPROVED","WITH_ISSUES"]');

        const adResps = await Promise.all([
          safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}?fields=account_status,disable_reason,currency,balance,amount_spent,spend_cap,is_prepay_account,funding_source_details&access_token=${encMaster}`),
          safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/insights?date_preset=today&fields=spend,reach,impressions,frequency,ctr,cpm&access_token=${encMaster}`),
          safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/insights?date_preset=last_7d&fields=spend,reach,impressions,frequency,ctr,cpm&access_token=${encMaster}`),
          safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/insights?date_preset=this_month&fields=spend,reach,impressions,frequency,ctr,cpm&access_token=${encMaster}`),
          safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/campaigns?effective_status=${campStatuses}&fields=${campFields}&limit=40&access_token=${encMaster}`),
          safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/ads?effective_status=${badAdStatuses}&fields=name,effective_status,issues_info,ad_review_feedback&limit=20&access_token=${encMaster}`),
          safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/insights?date_preset=last_14d&time_increment=1&fields=date_start,spend,reach,impressions,frequency,ctr,cpm&limit=16&access_token=${encMaster}`),
          safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/ads?effective_status=${adStatuses}&fields=${adLevelFields}&limit=40&access_token=${encMaster}`),
          safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/insights?level=campaign&date_preset=today&fields=campaign_id,campaign_name,objective,${insFields}&limit=50&access_token=${encMaster}`),
          safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/insights?level=campaign&date_preset=last_7d&fields=campaign_id,campaign_name,objective,${insFields}&limit=50&access_token=${encMaster}`),
          safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/insights?level=campaign&date_preset=this_month&fields=campaign_id,campaign_name,objective,${insFields}&limit=50&access_token=${encMaster}`)
        ]);
        if (adResps.some(isTokenExpiredError)) { out.tokenExpired = true; return out; }

        let [adAccJ, insTodayJ, ins7dJ, insMonthJ, campJ, badAdsJ, ins14dDailyJ, allAdsJ, campTodayInsJ, camp7dInsJ, campMonthInsJ] = adResps;
        if (campJ && campJ.error && !isTokenExpiredError(campJ)) {
          const fbCamp = await safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/campaigns?effective_status=${campStatuses}&fields=id,name,objective,effective_status,daily_budget,lifetime_budget,start_time,stop_time&limit=40&access_token=${encMaster}`);
          if (isTokenExpiredError(fbCamp)) { out.tokenExpired = true; return out; }
          if (fbCamp && !fbCamp.error) campJ = fbCamp;
        }
        if (adAccJ && adAccJ.error && !isTokenExpiredError(adAccJ)) {
          const em = String((adAccJ.error && adAccJ.error.message) || '').toLowerCase();
          if (em.includes('funding_source_details') || em.includes('is_prepay_account') || Number(adAccJ.error.code) === 100) {
            const fallbackAcc = await safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}?fields=account_status,disable_reason,currency,balance,amount_spent,spend_cap&access_token=${encMaster}`);
            if (isTokenExpiredError(fallbackAcc)) { out.tokenExpired = true; return out; }
            if (fallbackAcc && !fallbackAcc.error) adAccJ = fallbackAcc;
          }
        }
        if (allAdsJ && allAdsJ.error && Number(allAdsJ.error.code) === 100) {
          const adFieldsNoThumb = encodeURIComponent(
            'id,name,campaign_id,effective_status,' +
            `insights.date_preset(today).as(insights_today){${insFields}},` +
            `insights.date_preset(last_7d).as(insights_7d){${insFields}},` +
            `insights.date_preset(this_month).as(insights_month){${insFields}}`
          );
          const fbAds = await safeFetchJson(`https://graph.facebook.com/v21.0/${encAct}/ads?effective_status=${adStatuses}&fields=${adFieldsNoThumb}&limit=60&access_token=${encMaster}`);
          if (isTokenExpiredError(fbAds)) { out.tokenExpired = true; return out; }
          if (fbAds && !fbAds.error) allAdsJ = fbAds;
        }

        if (!adAccJ.error || !insTodayJ.error || !campJ.error || !badAdsJ.error) {
          const currency = (!adAccJ.error && adAccJ.currency) ? String(adAccJ.currency) : 'EGP';
          const div = ZERO_DEC_CURRENCIES[currency] ? 1 : 100;
          const statusCode = (!adAccJ.error && adAccJ.account_status) ? Number(adAccJ.account_status) : 1;
          const accountStatusAr = mapAdAccountStatus(statusCode);
          const disableReasonAr = (!adAccJ.error && adAccJ.disable_reason) ? mapDisableReason(Number(adAccJ.disable_reason)) : '';
          const metaBalance = (!adAccJ.error && adAccJ.balance) ? Math.round((Number(adAccJ.balance) / div) * 100) / 100 : 0;
          const amountSpent = (!adAccJ.error && adAccJ.amount_spent) ? Math.round((Number(adAccJ.amount_spent) / div) * 100) / 100 : 0;
          const spendCap = (!adAccJ.error && adAccJ.spend_cap) ? Math.round((Number(adAccJ.spend_cap) / div) * 100) / 100 : 0;
          const spendCapLeft = spendCap > 0 ? Math.max(0, Math.round((spendCap - amountSpent) * 100) / 100) : null;
          const isPrepayAccount = (!adAccJ.error && (adAccJ.is_prepay_account === true || adAccJ.is_prepay_account === false)) ? adAccJ.is_prepay_account : null;
          const fundsInfo = (!adAccJ.error && adAccJ.funding_source_details) ? parseFundingSourceFunds(adAccJ.funding_source_details, Boolean(isPrepayAccount), currency) : { fundsBalance: null, fundingDisplayString: '', fundingType: 0, hasBalanceKeyword: false };
          const fundsBalance = fundsInfo.fundsBalance;
          const fundingDisplayString = fundsInfo.fundingDisplayString;
          const fundingType = fundsInfo.fundingType;

          const pToday = parseAccountSummaryInsight((!insTodayJ.error && insTodayJ.data && insTodayJ.data[0]) ? insTodayJ.data[0] : null);
          const p7d = parseAccountSummaryInsight((!ins7dJ.error && ins7dJ.data && ins7dJ.data[0]) ? ins7dJ.data[0] : null);
          const pMonth = parseAccountSummaryInsight((!insMonthJ.error && insMonthJ.data && insMonthJ.data[0]) ? insMonthJ.data[0] : null);

          const rawDaily = (!ins14dDailyJ.error && Array.isArray(ins14dDailyJ.data)) ? ins14dDailyJ.data.map(r => ({
            date: String(r.date_start || '').slice(0, 10),
            spend: Math.round((Number(r.spend) || 0) * 100) / 100,
            reach: Number(r.reach) || 0,
            impressions: Number(r.impressions) || 0,
            ctr: Math.round((Number(r.ctr) || 0) * 100) / 100,
            frequency: Math.round((Number(r.frequency) || 0) * 100) / 100
          })).filter(r => Boolean(r.date)).sort((a, b) => a.date.localeCompare(b.date)) : [];

          const yestDate = addDaysClient(APP_DATA.today, -1);
          const pastRows = rawDaily.filter(r => r.date < APP_DATA.today);
          const yestRow = pastRows.find(r => r.date === yestDate) || (pastRows.length ? pastRows[pastRows.length - 1] : null);
          const prev7Rows = pastRows.length > 7 ? pastRows.slice(0, pastRows.length - 7) : [];
          let prev7d = null;
          if (prev7Rows.length) {
            const pSp = Math.round(prev7Rows.reduce((s, x) => s + x.spend, 0) * 100) / 100;
            const pRe = prev7Rows.reduce((s, x) => s + x.reach, 0);
            const pCtr = Math.round((prev7Rows.reduce((s, x) => s + x.ctr, 0) / prev7Rows.length) * 100) / 100;
            prev7d = { spend: pSp, reach: pRe, ctr: pCtr };
          }
          const comparison = (yestRow || prev7d) ? { yesterday: yestRow, prev7d } : null;
          const dailySeries = pastRows.slice(-6).map(r => ({ date: r.date, spend: r.spend, reach: r.reach, ctr: r.ctr }));
          dailySeries.push({ date: APP_DATA.today, spend: pToday.spend, reach: pToday.reach, ctr: pToday.ctr });

          const adsByCampaign = {};
          if (!allAdsJ.error && Array.isArray(allAdsJ.data)) {
            allAdsJ.data.forEach(ad => {
              if (!ad || !ad.campaign_id) return;
              const cid = String(ad.campaign_id);
              if (!adsByCampaign[cid]) adsByCampaign[cid] = [];
              adsByCampaign[cid].push(ad);
            });
          }

          const nowMs = Date.now(), alerts = [];
          if (statusCode !== 1) {
            const msg = `🚨 الحساب الإعلاني: ${accountStatusAr}${disableReasonAr ? ' — ' + disableReasonAr : ''}`;
            alerts.push({ level:'danger', code:'account_issue', title:'مشكلة في الحساب الإعلاني', detail:msg, text:msg });
          }
          if (!badAdsJ.error && Array.isArray(badAdsJ.data)) {
            badAdsJ.data.forEach(ad => {
              const st = ad.effective_status === 'DISAPPROVED' ? 'مرفوض' : 'فيه مشكلة';
              const reason = extractAdIssueReason(ad);
              const txt = `🚨 إعلان "${ad.name}" (${st})${reason ? ': ' + reason : ''}`;
              alerts.push({ level:'danger', code:'ad_issue', title:`إعلان ${st}: ${ad.name}`, detail:reason || 'راجع الإعلان في Ads Manager', text:txt });
            });
          }

          const campaigns = [];
          let totalDailyBudget = 0, totalLifetimeBudget = 0, activeCount = 0, pausedSpentCount = 0;

          if (!campJ.error && Array.isArray(campJ.data)) {
            campJ.data.forEach(c => {
              const eff = String(c.effective_status || 'ACTIVE');
              const isPaused = eff === 'PAUSED';
              const adsets = (c.adsets && Array.isArray(c.adsets.data)) ? c.adsets.data : [];
              const goalSpec = detectCampaignGoal(c.objective, adsets);

              const cTodayRow = (campTodayInsJ && !campTodayInsJ.error && Array.isArray(campTodayInsJ.data)) ? campTodayInsJ.data.find(r => String(r.campaign_id) === String(c.id)) : null;
              const c7dRow = (camp7dInsJ && !camp7dInsJ.error && Array.isArray(camp7dInsJ.data)) ? camp7dInsJ.data.find(r => String(r.campaign_id) === String(c.id)) : null;
              const cMonthRow = (campMonthInsJ && !campMonthInsJ.error && Array.isArray(campMonthInsJ.data)) ? campMonthInsJ.data.find(r => String(r.campaign_id) === String(c.id)) : null;
              const cToday = parseCampaignInsight(cTodayRow, goalSpec);
              const c7d = parseCampaignInsight(c7dRow, goalSpec);
              const cMonth = parseCampaignInsight(cMonthRow, goalSpec);

              if (isPaused && cMonth.spend <= 0 && c7d.spend <= 0 && cToday.spend <= 0) return;
              if (isPaused) pausedSpentCount++;
              if (eff === 'ACTIVE') activeCount++;

              let dailyB = 0, lifeB = 0, budgetMode = '';
              if (Number(c.daily_budget) > 0) { dailyB = Number(c.daily_budget) / div; budgetMode = 'يومي CBO'; }
              else if (Number(c.lifetime_budget) > 0) { lifeB = Number(c.lifetime_budget) / div; budgetMode = 'إجمالي CBO'; }
              else {
                adsets.forEach(as => {
                  const ae = String(as.effective_status || '');
                  if (!isPaused && (ae === 'PAUSED' || ae === 'ARCHIVED' || ae === 'DELETED')) return;
                  if (Number(as.daily_budget) > 0) dailyB += Number(as.daily_budget) / div;
                  if (Number(as.lifetime_budget) > 0) lifeB += Number(as.lifetime_budget) / div;
                });
                if (dailyB > 0 && lifeB > 0) budgetMode = 'مختلط ABO';
                else if (dailyB > 0) budgetMode = 'يومي ABO';
                else if (lifeB > 0) budgetMode = 'إجمالي ABO';
              }
              dailyB = Math.round(dailyB * 100) / 100; lifeB = Math.round(lifeB * 100) / 100;
              if (eff === 'ACTIVE') { totalDailyBudget += dailyB; totalLifetimeBudget += lifeB; }

              let stCode = eff, stAr = isPaused ? 'متوقفة' : (eff === 'ACTIVE' ? 'شغالة' : (eff === 'WITH_ISSUES' ? 'فيها مشكلة' : (eff === 'IN_PROCESS' || eff === 'PENDING_REVIEW' ? 'قيد المراجعة' : eff)));
              if (eff === 'ACTIVE') {
                const hasFail = adsets.some(as => as.effective_status === 'ACTIVE' && as.learning_stage_info && as.learning_stage_info.status === 'FAIL');
                const hasLearn = adsets.some(as => as.effective_status === 'ACTIVE' && as.learning_stage_info && as.learning_stage_info.status === 'LEARNING');
                if (hasFail) { stCode = 'LEARNING_LIMITED'; stAr = 'تعلم محدود'; }
                else if (hasLearn) { stCode = 'LEARNING'; stAr = 'مرحلة التعلم'; }
              }

              let minEndMs = null;
              if (!isPaused && c.stop_time) { const t = Date.parse(c.stop_time); if (!isNaN(t) && t > nowMs) minEndMs = t; }
              if (!isPaused) adsets.forEach(as => { if (as.effective_status === 'ACTIVE' && as.end_time) { const t = Date.parse(as.end_time); if (!isNaN(t) && t > nowMs && (minEndMs === null || t < minEndMs)) minEndMs = t; } });
              const hoursLeft = minEndMs !== null ? Math.max(1, Math.round((minEndMs - nowMs) / 3600000)) : null;
              const endingSoon = Boolean(eff === 'ACTIVE' && hoursLeft !== null && hoursLeft <= 24);
              const endDate = minEndMs !== null ? new Date(minEndMs).toISOString().slice(0, 10) : '';

              const startMs = c.start_time ? Date.parse(c.start_time) : 0;
              const alreadyStarted = !startMs || isNaN(startMs) || startMs <= nowMs - 3600000;
              const prevMetaCheck = (acc.fbAdsReport && acc.fbAdsReport._meta) ? acc.fbAdsReport._meta : {};
              const prevFundsNum = (acc.fbAdsReport && acc.fbAdsReport.fundsBalance !== null && acc.fbAdsReport.fundsBalance !== undefined) ? Number(acc.fbAdsReport.fundsBalance) : null;
              const justRecharged = Boolean(fundsBalance !== null && prevFundsNum !== null && isFinite(prevFundsNum) && (Number(fundsBalance) - prevFundsNum) >= 50);
              const inRechargeGrace = justRecharged || Boolean(prevMetaCheck.lastRechargedAtMs && (nowMs - Number(prevMetaCheck.lastRechargedAtMs)) < 3 * 3600000);
              const localHourNow = new Date().getHours();
              const hasActiveAdSet = !adsets.length || adsets.some(as => {
                if (String(as.effective_status || '') !== 'ACTIVE') return false;
                const aStart = as.start_time ? Date.parse(as.start_time) : 0;
                return !aStart || isNaN(aStart) || aStart <= nowMs - 1800000;
              });
              const accountBlockedFromDelivery = Boolean(
                statusCode !== 1 ||
                (spendCapLeft !== null && spendCapLeft <= 0) ||
                (typeof fundsBalance === 'number' && !Number.isNaN(fundsBalance) && fundsBalance <= FUNDS_EMPTY_THRESHOLD)
              );
              const silentStop = Boolean(!accountBlockedFromDelivery && !inRechargeGrace && localHourNow >= 11 && eff === 'ACTIVE' && alreadyStarted && hasActiveAdSet && cToday.spend === 0);
              const zeroResultsBurn = Boolean(eff === 'ACTIVE' && !cToday.isAwareness && cToday.spend >= burnThreshold && cToday.results === 0);
              const fatigueFreq = Math.max(Number(c7d.frequency) || 0, Number(cToday.frequency) || 0);
              const adFatigue = Boolean(eff === 'ACTIVE' && fatigueFreq >= 3.5);
              const cprSpikePct = (eff === 'ACTIVE' && !cToday.isAwareness && cToday.spend >= 20 && cToday.results >= 1 && c7d.results >= 3 && c7d.cpr > 0)
                ? Math.round(((cToday.cpr - c7d.cpr) / c7d.cpr) * 100) : 0;
              const cprSpike = Boolean(cprSpikePct >= 30);

              if (silentStop) alerts.push({ level:'danger', code:'silent_stop', campId:String(c.id), title:`🔇 توقف صامت: ${c.name}`, detail:'الحملة نشطة لكن صرفها اليوم = 0 (بعد 11 صباحاً وبدون شحن حديث)', text:`🔇 حملة "${c.name}" نشطة لكن صرفها اليوم 0 (توقف صامت)` });
              if (zeroResultsBurn) alerts.push({ level:'warn', code:'zero_results', title:`🔥 صرف بدون نتائج: ${c.name}`, detail:`صرفت ${cToday.spend} ${currency} اليوم بدون أي ${cToday.resultLabel} (الحد: ${burnThreshold})`, text:`🔥 حملة "${c.name}" صرفت ${cToday.spend} ${currency} اليوم بدون ${cToday.resultLabel}` });
              if (adFatigue) alerts.push({ level:'warn', code:'ad_fatigue', title:`😵 إرهاق إعلاني (${fatigueFreq.toFixed(1)}): ${c.name}`, detail:`التكرار وصل ${fatigueFreq.toFixed(2)} — يفضّل تجديد الكرياتيف`, text:`😵 إرهاق إعلاني لحملة "${c.name}" (التكرار ${fatigueFreq.toFixed(1)} — غيّر الكرياتيف)` });
              if (cprSpike) alerts.push({ level:'warn', code:'cpr_spike', title:`📈 ارتفاع CPR (+${cprSpikePct}%): ${c.name}`, detail:`سعر النتيجة اليوم ${cToday.cpr} ${currency} مقابل متوسط 7 أيام ${c7d.cpr} ${currency}`, text:`📈 ارتفاع مفاجئ في سعر النتيجة (+${cprSpikePct}%) لحملة "${c.name}"` });
              if (endingSoon) alerts.push({ level:'warn', code:'ending_soon', title:`⏰ تنتهي خلال ${hoursLeft} ساعة: ${c.name}`, detail:`تنتهي يوم ${endDate}`, text:`⏰ حملة "${c.name}" هتنتهي خلال ${hoursLeft} ساعة (${endDate})` });
              if (stCode === 'LEARNING_LIMITED') alerts.push({ level:'warn', code:'learning_limited', title:`📉 تعلم محدود: ${c.name}`, detail:'Learning Limited', text:`📉 حملة "${c.name}" في حالة تعلم محدود` });

              const rawAds = adsByCampaign[String(c.id)] || [];
              const campAds = rawAds.map(ad => {
                const aToday = parseCampaignInsight((ad.insights_today && ad.insights_today.data && ad.insights_today.data[0]) ? ad.insights_today.data[0] : null, goalSpec);
                const a7d = parseCampaignInsight((ad.insights_7d && ad.insights_7d.data && ad.insights_7d.data[0]) ? ad.insights_7d.data[0] : null, goalSpec);
                const aMonth = parseCampaignInsight((ad.insights_month && ad.insights_month.data && ad.insights_month.data[0]) ? ad.insights_month.data[0] : null, goalSpec);
                return {
                  id: ad.id,
                  name: ad.name || 'إعلان',
                  status: String(ad.effective_status || 'ACTIVE'),
                  thumbnail: (ad.creative && ad.creative.thumbnail_url) ? String(ad.creative.thumbnail_url) : '',
                  today: aToday, last7d: a7d, thisMonth: aMonth
                };
              }).filter(x => x.status === 'ACTIVE' || x.thisMonth.spend > 0 || x.last7d.spend > 0 || x.today.spend > 0)
                .sort((a, b) => (b.thisMonth.spend - a.thisMonth.spend) || (b.today.spend - a.today.spend))
                .slice(0, 15);

              campaigns.push({ id:c.id, name:c.name, isPaused, goalAr:goalSpec.goalAr, statusCode:stCode, statusAr:stAr, dailyBudget:dailyB, lifetimeBudget:lifeB, budgetMode, endDate, hoursLeft, endingSoon, silentStop, zeroResultsBurn, adFatigue, fatigueFreq, cprSpike, cprSpikePct, today:cToday, last7d:c7d, thisMonth:cMonth, ads:campAds });
            });
          }

          const seenCampIds = new Set(campaigns.map(x => String(x.id)));
          if (campMonthInsJ && !campMonthInsJ.error && Array.isArray(campMonthInsJ.data)) {
            campMonthInsJ.data.forEach(row => {
              const cid = String(row.campaign_id || '');
              if (!cid || seenCampIds.has(cid)) return;
              const sp = Number(row.spend) || 0;
              if (sp <= 0) return;
              const goalSpec = detectCampaignGoal(row.objective || '', []);
              const cTodayRow = (campTodayInsJ && !campTodayInsJ.error && Array.isArray(campTodayInsJ.data)) ? campTodayInsJ.data.find(r => String(r.campaign_id) === cid) : null;
              const c7dRow = (camp7dInsJ && !camp7dInsJ.error && Array.isArray(camp7dInsJ.data)) ? camp7dInsJ.data.find(r => String(r.campaign_id) === cid) : null;
              const cToday = parseCampaignInsight(cTodayRow, goalSpec);
              const c7d = parseCampaignInsight(c7dRow, goalSpec);
              const cMonth = parseCampaignInsight(row, goalSpec);
              pausedSpentCount++;
              seenCampIds.add(cid);
              campaigns.push({
                id: cid, name: row.campaign_name || ('حملة ' + cid), isPaused: true,
                goalAr: goalSpec.goalAr, statusCode: 'PAUSED', statusAr: 'متوقفة',
                dailyBudget: 0, lifetimeBudget: 0, budgetMode: '', endDate: '', hoursLeft: null,
                endingSoon: false, silentStop: false, zeroResultsBurn: false,
                adFatigue: false, fatigueFreq: 0, cprSpike: false, cprSpikePct: 0,
                today: cToday, last7d: c7d, thisMonth: cMonth, ads: []
              });
            });
          }

                    campaigns.sort((a, b) => (Number(Boolean(a.isPaused)) - Number(Boolean(b.isPaused))) || (Number((b.thisMonth || {}).spend || 0) - Number((a.thisMonth || {}).spend || 0)));

          totalDailyBudget = Math.round(totalDailyBudget * 100) / 100;
          totalLifetimeBudget = Math.round(totalLifetimeBudget * 100) / 100;

          const hasRealFunds = Boolean(fundsBalance !== null && (isPrepayAccount === true || fundsInfo.hasBalanceKeyword));
          if (spendCap > 0 && spendCapLeft !== null) {
            if (spendCapLeft <= 0) alerts.push({ level:'danger', code:'spend_cap', title:'🚨 الحساب الإعلاني فصل (وصل لحد الصرف)', detail:`الحد الأقصى: ${spendCap.toLocaleString()} ${currency} — ارفع أو صفّر حد الصرف في ميتا`, text:`🚨 الحساب الإعلاني فصل بسبب الوصول لحد الصرف (${spendCap.toLocaleString()} ${currency})` });
            else if (!hasRealFunds && totalDailyBudget > 0 && spendCapLeft <= totalDailyBudget * 2) alerts.push({ level:'warn', code:'spend_cap', title:'⚠️ حد الصرف في ميتا قرب يخلص', detail:`متبقي ${spendCapLeft} ${currency}`, text:`⚠️ حد الصرف في ميتا قرب يخلص (متبقي ${spendCapLeft} ${currency})` });
          }
          if (hasRealFunds) {
            if (fundsBalance <= FUNDS_EMPTY_THRESHOLD) alerts.push({ level:'danger', code:'funds_low', title:'🚨 رصيد Funds خلص!', detail:`${Number(fundsBalance).toLocaleString()} ${currency}`, text:`🚨 رصيد Funds في ميتا خلص (${Number(fundsBalance).toLocaleString()} ${currency})` });
            else if (totalDailyBudget > 0 && fundsBalance <= totalDailyBudget * 2) {
              const estDays = Math.round((fundsBalance / totalDailyBudget) * 10) / 10;
              alerts.push({ level:'warn', code:'funds_low', title:'⚠️ رصيد Funds قرب يخلص', detail:`متبقي ${fundsBalance.toLocaleString()} ${currency} (~${estDays} يوم)`, text:`⚠️ رصيد Funds في ميتا قرب يخلص (متبقي ${fundsBalance.toLocaleString()} ${currency})` });
            }
          }

          patch.fb_ad_spend_today = pToday.spend;
          patch.fb_active_campaigns = activeCount;
          patch.fb_daily_budget = totalDailyBudget;
          patch.fb_ad_issues_count = alerts.length;
          patch.fb_ad_issues_text = alerts.slice(0, 3).map(x => x.text).join(' • ');
          const prevRep = (acc.fbAdsReport && typeof acc.fbAdsReport === 'object') ? acc.fbAdsReport : {};
          const nextMeta = (prevRep._meta && typeof prevRep._meta === 'object') ? Object.assign({}, prevRep._meta) : {};
          const nextLogs = Array.isArray(nextMeta.activityLog) ? nextMeta.activityLog.slice(0, 44) : [];
          const pushAutoLog = (type, text) => {
            nextLogs.unshift({ date: APP_DATA.today, time: nowTime, type, text });
          };
          // Auto Top-up Detection (Meta Funds increased by >= 50 in same currency)
          if (fundsBalance !== null && prevRep.fundsBalance !== null && prevRep.fundsBalance !== undefined && isFinite(Number(prevRep.fundsBalance))) {
            const prevF = Number(prevRep.fundsBalance);
            const curF = Number(fundsBalance);
            const sameCur = !prevRep.currency || prevRep.currency === currency;
            if (sameCur && (curF - prevF) >= 50) {
              const diffAmt = Math.round((curF - prevF) * 100) / 100;
              pushAutoLog('topup', `شحن تلقائي مرصود في Meta Funds (+${diffAmt.toLocaleString()} ${currency}: ${prevF.toLocaleString()} ← ${curF.toLocaleString()})`);
              nextMeta.lastRechargedAtMs = Date.now();
              out.autoTopups = (out.autoTopups || 0) + 1;
            }
          }
          // Auto Campaign Change Log
          if (Array.isArray(prevRep.campaigns) && prevRep.campaigns.length > 0 && Array.isArray(campaigns)) {
            const prevCampMap = {};
            prevRep.campaigns.forEach(pc => { if (pc && pc.id) prevCampMap[String(pc.id)] = pc; });
            const curCampMap = {};
            campaigns.forEach(cc => { if (cc && cc.id) curCampMap[String(cc.id)] = cc; });
            campaigns.forEach(cc => {
              const cid = String(cc.id);
              const prevC = prevCampMap[cid];
              if (!prevC && cc.statusCode === 'ACTIVE') {
                pushAutoLog('campaign', `حملة جديدة نشطة: "${cc.name}"`);
              } else if (prevC && prevC.statusCode !== cc.statusCode) {
                if (cc.statusCode === 'WITH_ISSUES' || cc.statusCode === 'DISAPPROVED') {
                  pushAutoLog('campaign', `تنبيه حملة (${cc.statusAr}): "${cc.name}"`);
                } else if (prevC.statusCode === 'ACTIVE' && cc.isPaused) {
                  pushAutoLog('campaign', `توقّفت حملة كانت نشطة: "${cc.name}"`);
                } else if (prevC.isPaused && cc.statusCode === 'ACTIVE') {
                  pushAutoLog('campaign', `تم إعادة تشغيل حملة: "${cc.name}"`);
                }
              }
            });
            prevRep.campaigns.forEach(pc => {
              if (pc && pc.statusCode === 'ACTIVE' && !curCampMap[String(pc.id)]) {
                pushAutoLog('campaign', `توقّفت حملة كانت نشطة: "${pc.name}"`);
              }
            });
          }
          nextMeta.activityLog = nextLogs.slice(0, 50);
          patch.fb_ads_report = {
            currency, accountStatusCode:statusCode, accountStatusAr, disableReasonAr,
            metaBalance, amountSpent, spendCap, spendCapLeft, isPrepayAccount, fundsBalance, fundingDisplayString, fundingType,
            totalDailyBudget, totalLifetimeBudget, pausedSpentCount,
            periods: { today:pToday, last7d:p7d, thisMonth:pMonth },
            comparison, dailySeries,
            campaigns, alerts, syncedAt: APP_DATA.today + ' ' + nowTime, _meta: (() => {
              const ymNow = String(APP_DATA.today || '').slice(0, 7);
              if (ymNow && pMonth) {
                const snaps = Array.isArray(nextMeta.monthlySnapshots) ? nextMeta.monthlySnapshots.filter(x => x && x.ym !== ymNow) : [];
                const monthRes = campaigns.reduce((sumR, cc) => sumR + Number((cc.thisMonth && cc.thisMonth.results) || 0), 0);
                const salesArr = Array.isArray(nextMeta.salesLog) ? nextMeta.salesLog.filter(s => String(s.date || '').startsWith(ymNow)) : [];
                const mSales = Math.round(salesArr.reduce((sumS, s) => sumS + (Number(s.amount) || 0), 0) * 100) / 100;
                const mSpend = Number(pMonth.spend || 0);
                snaps.push({
                  ym: ymNow, currency, spend: mSpend, reach: Number(pMonth.reach || 0),
                  results: monthRes, ctr: Number(pMonth.ctr || 0),
                  cpr: monthRes > 0 ? Math.round((mSpend / monthRes) * 100) / 100 : 0,
                  sales: mSales, roas: (mSpend > 0 && mSales > 0) ? Math.round((mSales / mSpend) * 100) / 100 : 0,
                  fbFollowers: Number(patch.fb_followers || acc.fbFollowers || 0),
                  igFollowers: Number(patch.ig_followers || acc.igFollowers || 0),
                  updatedAt: APP_DATA.today
                });
                snaps.sort((x, y) => String(y.ym).localeCompare(String(x.ym)));
                nextMeta.monthlySnapshots = snaps.slice(0, 12);
              }
              return nextMeta;
            })()
          };
          if (fundsBalance !== null) { out.fundsFound = 1; out.fundsBalance = fundsBalance; out.fundsCurrency = currency; }
          out.alertsCount = alerts.length;
          out.adsSynced = 1;
        }
      }

      // Auto-Complete matching open tasks on Sync (Publish today or Live Story today)
      const pubTodayNow = Boolean(patch.last_publish && patch.last_publish === APP_DATA.today);
      const storyLiveNow = Boolean((patch.fb_live_stories_count && patch.fb_live_stories_count > 0) || (patch.ig_live_stories_count && patch.ig_live_stories_count > 0));
      if (!IS_READONLY && (pubTodayNow || storyLiveNow) && Array.isArray(APP_DATA.tasks)) {
        const pubRe = /(نشر|بوست|محتوى|ريل|فيديو|post|reel)/i;
        const stRe = /(ستوري|قصص|story|stories)/i;
        const toClose = APP_DATA.tasks.filter(t => {
          if (!t || t.status === 'تم' || t.accountName !== acc.name) return false;
          if (t.date && t.date > APP_DATA.today) return false;
          const hay = `${t.type || ''} ${t.otherType || ''} ${t.details || ''}`;
          if (pubTodayNow && pubRe.test(hay)) return true;
          if (storyLiveNow && stRe.test(hay)) return true;
          return false;
        });
        if (toClose.length) {
          const idsToClose = toClose.map(t => t.id);
          const { error: tErr } = await sb.from('tasks').update({ status: 'تم' }).in('id', idsToClose);
          if (!tErr) {
            out.autoCompletedTasks = (out.autoCompletedTasks || 0) + idsToClose.length;
            const repObj = patch.fb_ads_report || ((acc.fbAdsReport && typeof acc.fbAdsReport === 'object') ? Object.assign({}, acc.fbAdsReport) : {});
            const mObj = (repObj._meta && typeof repObj._meta === 'object') ? Object.assign({}, repObj._meta) : {};
            const lArr = Array.isArray(mObj.activityLog) ? mObj.activityLog.slice(0, 48) : [];
            lArr.unshift({ date: APP_DATA.today, time: nowTime, type: 'auto_task', text: `إغلاق تلقائي لـ ${idsToClose.length} مهمة بعد رصد التنفيذ في المزامنة` });
            mObj.activityLog = lArr;
            repObj._meta = mObj;
            patch.fb_ads_report = repObj;
          }
        }
      }
      if (tp && patch.material_left !== undefined && Number(patch.material_left) <= 2) {
        out.lowMaterialWarn = acc.name;
      }

      if (Object.keys(patch).length > 0) {
        const { error } = await sb.from('accounts').update(patch).eq('id', acc.id);
        if (error) throw error;
      }
      return out;
    }

    // ====== V13.0: 1-Click Meta Asset Scanner (Pages + IG + Ad Accounts) ======
    let SCAN_TAB = 'pages';
    let SCAN_PAGES = [];
    let SCAN_ADS = [];
    let SCAN_SEL_PAGES = new Set();
    let SCAN_SEL_ADS = new Set();
    let SCAN_PAGE_LINKS = {};
    let SCAN_AD_LINKS = {};

    function openMetaScannerModal() {
      if (IS_READONLY) return;
      const masterToken = (APP_DATA.settings || {}).fb_access_token;
      if (!masterToken) {
        showToast('Add Meta Access Token in Settings first.');
        switchTab('settings');
        return;
      }
      SCAN_TAB = 'pages';
      const sInp = document.getElementById('scanSearch');
      if (sInp) sInp.value = '';
      document.querySelectorAll('#scanTypeTabs .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.stype === 'pages'));
      document.getElementById('metaScannerModal').classList.remove('hidden');
      if (!SCAN_PAGES.length && !SCAN_ADS.length) runMetaScan();
      else renderMetaScannerList();
    }

    function closeMetaScannerModal() {
      document.getElementById('metaScannerModal').classList.add('hidden');
    }

    function setScanTab(tab) {
      SCAN_TAB = (tab === 'ads') ? 'ads' : 'pages';
      document.querySelectorAll('#scanTypeTabs .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.stype === SCAN_TAB));
      renderMetaScannerList();
    }

    function findMatchingAccountId(pageId, adAccountId, name) {
      const pid = String(pageId || '').trim();
      const aid = String(adAccountId || '').replace(/^act_/i, '').trim();
      const nm = String(name || '').trim().toLowerCase();
      const accs = APP_DATA.accounts || [];
      if (pid) {
        const m = accs.find(a => String(a.pageId || '').trim() === pid);
        if (m) return m.id;
      }
      if (aid) {
        const m = accs.find(a => String(a.adAccountId || '').replace(/^act_/i, '').trim() === aid);
        if (m) return m.id;
      }
      if (nm) {
        const m = accs.find(a => String(a.name || '').trim().toLowerCase() === nm);
        if (m) return m.id;
      }
      return '__new__';
    }

    async function runMetaScan() {
      const masterToken = (APP_DATA.settings || {}).fb_access_token;
      if (!masterToken) { showToast('Add Meta Access Token in Settings first.'); return; }
      setLoading(true, 'Scanning Meta pages, Instagram & ad accounts...');
      try {
        const pages = [];
        let nextPages = `https://graph.facebook.com/v21.0/me/accounts?fields=id,name,followers_count,fan_count,picture.type(large){url},instagram_business_account{id,username,followers_count}&limit=100&access_token=${encodeURIComponent(masterToken)}`;
        for (let p = 0; p < 6 && nextPages; p++) {
          const resp = await safeFetchJson(nextPages);
          if (isTokenExpiredError(resp)) { setLoading(false); closeMetaScannerModal(); handleExpiredTokenUI(); return; }
          if (Array.isArray(resp && resp.data)) {
            resp.data.forEach(pg => {
              if (!pg || !pg.id) return;
              const ig = pg.instagram_business_account || null;
              pages.push({
                id: String(pg.id),
                name: String(pg.name || 'Page'),
                followers: Number(pg.followers_count !== undefined ? pg.followers_count : (pg.fan_count || 0)) || 0,
                pic: (pg.picture && pg.picture.data && pg.picture.data.url) ? String(pg.picture.data.url) : '',
                igId: ig && ig.id ? String(ig.id) : '',
                igUsername: ig && ig.username ? String(ig.username) : '',
                igFollowers: ig && ig.followers_count ? Number(ig.followers_count) || 0 : 0
              });
            });
          }
          nextPages = (resp && resp.paging && resp.paging.next) ? resp.paging.next : '';
        }

        const ads = [];
        let nextAds = `https://graph.facebook.com/v21.0/me/adaccounts?fields=id,account_id,name,currency,account_status&limit=100&access_token=${encodeURIComponent(masterToken)}`;
        for (let p = 0; p < 6 && nextAds; p++) {
          const resp = await safeFetchJson(nextAds);
          if (isTokenExpiredError(resp)) { setLoading(false); closeMetaScannerModal(); handleExpiredTokenUI(); return; }
          if (Array.isArray(resp && resp.data)) {
            resp.data.forEach(act => {
              if (!act || !act.id) return;
              const numId = String(act.account_id || act.id).replace(/^act_/i, '');
              ads.push({
                id: String(act.id),
                numId,
                name: String(act.name || ('Ad Account ' + numId)),
                currency: String(act.currency || 'EGP'),
                status: mapAdAccountStatus(Number(act.account_status || 1))
              });
            });
          }
          nextAds = (resp && resp.paging && resp.paging.next) ? resp.paging.next : '';
        }

        SCAN_PAGES = pages;
        SCAN_ADS = ads;
        SCAN_SEL_PAGES = new Set();
        SCAN_SEL_ADS = new Set();
        SCAN_PAGE_LINKS = {};
        SCAN_AD_LINKS = {};

        pages.forEach(pg => {
          const match = findMatchingAccountId(pg.id, '', pg.name);
          SCAN_PAGE_LINKS[pg.id] = match;
          if (match === '__new__') SCAN_SEL_PAGES.add(pg.id);
        });
        ads.forEach(act => {
          const match = findMatchingAccountId('', act.numId, act.name);
          SCAN_AD_LINKS[act.id] = match;
          if (match === '__new__') SCAN_SEL_ADS.add(act.id);
        });

        document.getElementById('scanPagesCount').textContent = pages.length;
        document.getElementById('scanAdsCount').textContent = ads.length;
        document.getElementById('scanMetaSub').textContent = `Found ${pages.length} Pages • ${ads.length} Ad Accounts`;
        renderMetaScannerList();
        showToast(`Scan complete: ${pages.length} Pages, ${ads.length} Ad Accounts`);
      } catch (err) {
        showToast('Scan error: ' + err.message);
      } finally {
        setLoading(false);
      }
    }

    function accountLinkOptionsHTML(selectedVal) {
      const accs = APP_DATA.accounts || [];
      const opts = [`<option value="__new__" ${selectedVal === '__new__' ? 'selected' : ''}>+ New Account</option>`];
      accs.forEach(a => {
        const sel = (String(a.id) === String(selectedVal)) ? 'selected' : '';
        opts.push(`<option value="${esc(a.id)}" ${sel}>Link: ${esc(a.name)}</option>`);
      });
      return opts.join('');
    }

    function getScanFilteredItems() {
      const q = String((document.getElementById('scanSearch') && document.getElementById('scanSearch').value) || '').trim().toLowerCase();
      const src = SCAN_TAB === 'ads' ? SCAN_ADS : SCAN_PAGES;
      if (!q) return src;
      return src.filter(it =>
        String(it.name || '').toLowerCase().includes(q) ||
        String(it.id || '').toLowerCase().includes(q) ||
        String(it.igUsername || '').toLowerCase().includes(q)
      );
    }

    function renderMetaScannerList() {
      const wrap = document.getElementById('scanListWrap');
      if (!wrap) return;
      const items = getScanFilteredItems();
      const isAds = SCAN_TAB === 'ads';
      const selSet = isAds ? SCAN_SEL_ADS : SCAN_SEL_PAGES;
      const linksMap = isAds ? SCAN_AD_LINKS : SCAN_PAGE_LINKS;

      const totalSel = SCAN_SEL_PAGES.size + SCAN_SEL_ADS.size;
      const badge = document.getElementById('scanSelectedBadge');
      if (badge) badge.textContent = `${totalSel} Selected`;
      const applyBtn = document.getElementById('btnApplyMetaScan');
      if (applyBtn) applyBtn.textContent = totalSel > 0 ? `تطبيق التحديد (${totalSel})` : 'تطبيق التحديد';

      if (!items.length) {
        wrap.innerHTML = `<div style="text-align:center; color:var(--muted); padding:20px; font-size:12.5px;">لا توجد عناصر مطابقة.</div>`;
        return;
      }

      wrap.innerHTML = items.map(it => {
        const checked = selSet.has(it.id);
        const linkVal = linksMap[it.id] || '__new__';
        const isLinkedExisting = linkVal !== '__new__';
        const avatar = (!isAds && it.pic)
          ? `<img class="avatar avatar-sm" src="${esc(it.pic)}" onerror="this.outerHTML='<span class=\'avatar-fallback avatar-sm\'>FB</span>'" />`
          : `<span class="avatar-fallback avatar-sm">${isAds ? 'AD' : 'FB'}</span>`;
        const subParts = isAds
          ? [it.id, it.currency, it.status]
          : [`ID: ${it.id}`, it.followers ? `${fmtNum(it.followers)} FB` : '', it.igUsername ? `@${it.igUsername}` : ''].filter(Boolean);

        return `<div class="scan-row ${checked ? 'is-selected' : ''}">
          <input type="checkbox" ${checked ? 'checked' : ''} onchange="toggleScanItem('${isAds ? 'ads' : 'pages'}', '${esc(it.id)}', this.checked)" />
          ${avatar}
          <div class="scan-body">
            <div class="scan-title">
              <span>${esc(it.name)}</span>
              ${isLinkedExisting ? '<span class="badge badge-ok">Matched</span>' : '<span class="badge badge-blue">New</span>'}
            </div>
            <div class="scan-sub">${esc(subParts.join(' • '))}</div>
          </div>
          <select class="scan-link-select" onchange="changeScanLink('${isAds ? 'ads' : 'pages'}', '${esc(it.id)}', this.value)">
            ${accountLinkOptionsHTML(linkVal)}
          </select>
        </div>`;
      }).join('');
    }

    function toggleScanItem(type, id, checked) {
      const set = type === 'ads' ? SCAN_SEL_ADS : SCAN_SEL_PAGES;
      if (checked) set.add(id);
      else set.delete(id);
      renderMetaScannerList();
    }

    function changeScanLink(type, id, targetVal) {
      if (type === 'ads') {
        SCAN_AD_LINKS[id] = targetVal;
        SCAN_SEL_ADS.add(id);
      } else {
        SCAN_PAGE_LINKS[id] = targetVal;
        SCAN_SEL_PAGES.add(id);
      }
      renderMetaScannerList();
    }

    function scanSelectAllVisible(selectOn) {
      const items = getScanFilteredItems();
      const set = SCAN_TAB === 'ads' ? SCAN_SEL_ADS : SCAN_SEL_PAGES;
      items.forEach(it => {
        if (selectOn) set.add(it.id);
        else set.delete(it.id);
      });
      renderMetaScannerList();
    }

    async function applyMetaScanSelection() {
      const chosenPages = SCAN_PAGES.filter(pg => SCAN_SEL_PAGES.has(pg.id));
      const chosenAds = SCAN_ADS.filter(act => SCAN_SEL_ADS.has(act.id));
      if (!chosenPages.length && !chosenAds.length) {
        showToast('اختر صفحة أو حساب إعلاني واحد على الأقل.');
        return;
      }

      setLoading(true, 'Applying selected Meta assets...');
      let created = 0, updated = 0;
      const pendingUpdates = {};

      const ensurePatch = (accId) => {
        if (!pendingUpdates[accId]) pendingUpdates[accId] = {};
        return pendingUpdates[accId];
      };

      try {
        for (const pg of chosenPages) {
          const target = SCAN_PAGE_LINKS[pg.id] || '__new__';
          if (target === '__new__') {
            const row = {
              name: pg.name,
              page_id: pg.id,
              profile_pic: pg.pic || '',
              fb_followers: pg.followers || 0,
              ig_id: pg.igId || '',
              ig_username: pg.igUsername || '',
              ig_followers: pg.igFollowers || 0,
              rate_days: 1,
              track_posts: true,
              track_stories: true,
              track_ads: true
            };
            const { data, error } = await sb.from('accounts').insert(row).select('id').single();
            if (error) throw error;
            created++;
            const matchingAd = chosenAds.find(act =>
              (SCAN_AD_LINKS[act.id] || '__new__') === '__new__' &&
              String(act.name || '').trim().toLowerCase() === String(pg.name || '').trim().toLowerCase()
            );
            if (matchingAd && data && data.id) {
              SCAN_AD_LINKS[matchingAd.id] = data.id;
            }
          } else {
            const p = ensurePatch(target);
            p.page_id = pg.id;
            if (pg.pic) p.profile_pic = pg.pic;
            if (pg.followers) p.fb_followers = pg.followers;
            if (pg.igId) p.ig_id = pg.igId;
            if (pg.igUsername) p.ig_username = pg.igUsername;
            if (pg.igFollowers) p.ig_followers = pg.igFollowers;
          }
        }

        for (const act of chosenAds) {
          const target = SCAN_AD_LINKS[act.id] || '__new__';
          if (target === '__new__') {
            const row = {
              name: act.name,
              ad_account_id: act.id,
              rate_days: 1,
              track_posts: false,
              track_stories: false,
              track_ads: true
            };
            const { error } = await sb.from('accounts').insert(row);
            if (error) throw error;
            created++;
          } else {
            const p = ensurePatch(target);
            p.ad_account_id = act.id;
          }
        }

        const accIds = Object.keys(pendingUpdates);
        for (const accId of accIds) {
          const { error } = await sb.from('accounts').update(pendingUpdates[accId]).eq('id', accId);
          if (error) throw error;
          updated++;
        }

        closeMetaScannerModal();
        await loadAllData();
        SCAN_SEL_PAGES = new Set();
        SCAN_SEL_ADS = new Set();
        SCAN_PAGES.forEach(pg => { SCAN_PAGE_LINKS[pg.id] = findMatchingAccountId(pg.id, '', pg.name); });
        SCAN_ADS.forEach(act => { SCAN_AD_LINKS[act.id] = findMatchingAccountId('', act.numId, act.name); });
        showToast(`Done: ${created} added, ${updated} linked.`);
      } catch (err) {
        setLoading(false);
        showToast('Apply error: ' + err.message);
      }
    }

    function handleExpiredTokenUI() {
      document.getElementById('tokenExpiredBanner').classList.remove('hidden');
      showToast('⚠️ Meta Access Token expired. Update it in Settings. افتح «⚙️ الإعدادات» وجدّد التوكن ثم أعد المحاولة.');
      switchTab('settings');
    }

    async function syncSingleAccount(accId, refreshModal) {
      const masterToken = (APP_DATA.settings || {}).fb_access_token;
      if (!masterToken) { showToast('Add Meta Access Token in Settings first.'); switchTab('settings'); return; }
      const acc = APP_DATA.accounts.find(a => a.id === accId); if (!acc) return;
      const burnThreshold = (Number(APP_DATA.settings.burn_alert_threshold) > 0) ? Number(APP_DATA.settings.burn_alert_threshold) : 50;

      setLoading(true, `Syncing "${acc.name}" الآن...`);
      try {
        let pageTokens = {};
        if (acc.pageId && (isTrackPosts(acc) || isTrackStories(acc))) {
          const tkRes = await fetchAllPageTokens(masterToken);
          if (tkRes.tokenExpired) { setLoading(false); handleExpiredTokenUI(); return; }
          pageTokens = tkRes.tokens;
        }
        const nowTime = new Date().toTimeString().slice(0, 5);
        const out = await syncOneAccountCore(acc, pageTokens, masterToken, nowTime, burnThreshold);
        if (out.tokenExpired) { setLoading(false); handleExpiredTokenUI(); return; }

        await upsertSettings({ last_fb_sync: APP_DATA.today + ' ' + nowTime, fb_token_status: 'ok', last_sync_error: '' });
        document.getElementById('tokenExpiredBanner').classList.add('hidden');
        await loadAllData();
        if (refreshModal === 'camps' && !document.getElementById('campaignsModal').classList.contains('hidden')) renderCampaignsModal();
        else if (refreshModal === 'account' && !document.getElementById('accountModal').classList.contains('hidden')) openAccountModal(accId, 'summary');
        showToast(`Synced "${acc.name}" الآن${out.matDeducted ? ' (خصم -1 ماتريال تلقائياً)' : ''}${out.latestPub ? ` | 📝 آخر نشر: ${out.latestPub}${out.latestPubSource ? ' (' + out.latestPubSource + ')' : ''}` : ''}${out.fundsBalance !== null ? ` | 💰 Funds: ${Number(out.fundsBalance).toLocaleString()} ${out.fundsCurrency || ''}` : ''}${out.postError ? ' | ⚠️ خطأ قراءة البوستات: ' + out.postError : ''}`);
      } catch (err) { setLoading(false); showToast('خطأ في المزامنة: ' + err.message); }
    }

    async function syncFB() {
      const masterToken = (APP_DATA.settings || {}).fb_access_token;
      if (!masterToken) { showToast('Add Meta Access Token in Settings first.'); switchTab('settings'); return; }
      const targets = APP_DATA.accounts.filter(a => a.pageId || (a.adAccountId && isTrackAds(a)));
      if (!targets.length) { showToast('أضف Facebook Page ID أو Ad Account ID لحساباتك أولاً'); return; }
      const burnThreshold = (Number(APP_DATA.settings.burn_alert_threshold) > 0) ? Number(APP_DATA.settings.burn_alert_threshold) : 50;

      setLoading(true, '⏳ جاري التحقق من التوكن وجلب صلاحيات الصفحات...');
      try {
        const tkRes = await fetchAllPageTokens(masterToken);
        if (tkRes.tokenExpired) { setLoading(false); handleExpiredTokenUI(); return; }
        const pageTokens = tkRes.tokens;

        const nowTime = new Date().toTimeString().slice(0, 5);
        let syncedPages = 0, liveStoriesFound = 0, igSynced = 0, adsSynced = 0, totalFundsFound = 0, totalAlerts = 0, totalMatDeducted = 0, totalAutoTasks = 0, totalAutoTopups = 0;
        const lowMatNames = [];
        const postErrors = [];

        const BATCH_SIZE = 2;
        for (let i = 0; i < targets.length; i += BATCH_SIZE) {
          const batch = targets.slice(i, i + BATCH_SIZE);
          setLoading(true, `Meta Sync (${Math.min(i + batch.length, targets.length)} / ${targets.length}): ${batch.map(x => x.name).join(' • ')}`);
          const results = await Promise.all(batch.map(acc => syncOneAccountCore(acc, pageTokens, masterToken, nowTime, burnThreshold)));
          for (const out of results) {
            if (out.tokenExpired) { setLoading(false); handleExpiredTokenUI(); return; }
            syncedPages += out.syncedPage; liveStoriesFound += out.liveStory; igSynced += out.igSynced;
            adsSynced += out.adsSynced; totalFundsFound += out.fundsFound || 0; totalAlerts += out.alertsCount; totalMatDeducted += out.matDeducted;
            totalAutoTasks += out.autoCompletedTasks || 0; totalAutoTopups += out.autoTopups || 0; if (out.lowMaterialWarn) lowMatNames.push(out.lowMaterialWarn);
            if (out.postError) postErrors.push(out.postError);
          }
          if (i + BATCH_SIZE < targets.length) {
            await new Promise(r => setTimeout(r, 400));
          }
        }

        await upsertSettings({ last_fb_sync: APP_DATA.today + ' ' + nowTime, fb_token_status: 'ok', last_sync_error: '' });
        document.getElementById('tokenExpiredBanner').classList.add('hidden');
        await loadAllData();
        const errNote = postErrors.length ? ` | ⚠️ خطأ قراءة بوستات (${postErrors.length}): ${postErrors[0]}` : '';
        const autoBits = [];
        if (totalAutoTopups) autoBits.push(`💰 شحن مرصود (${totalAutoTopups})`);
        if (totalAutoTasks) autoBits.push(`✅ مهام أُغلقت تلقائياً (${totalAutoTasks})`);
        if (lowMatNames.length) autoBits.push(`📦 ماتريال قليلة: ${lowMatNames.slice(0, 2).join('، ')}`);
        if (autoBits.length) setTimeout(() => showToast('⚡ أتمتة المزامنة: ' + autoBits.join(' • ')), 2400);
        if (totalAlerts > 0) notifyCriticalAlertsOnDevice(false);
        showToast(`Meta Sync complete: ${syncedPages} صفحة | 🟢 ${liveStoriesFound} ستوري لايف | 📸 ${igSynced} إنستجرام | 💳 ${adsSynced} إعلانات${totalFundsFound > 0 ? ' | 💰 رصيد Funds: ' + totalFundsFound : ''}${totalMatDeducted > 0 ? ' | 📦 خصم ماتريال: ' + totalMatDeducted : ''}${totalAlerts > 0 ? ' | 🚨 ' + totalAlerts + ' تنبيه' : ''}${errNote}`);
      } catch (err) { setLoading(false); showToast('خطأ في المزامنة: ' + err.message); }
    }

