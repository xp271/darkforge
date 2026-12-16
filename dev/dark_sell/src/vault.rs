//! 木箱勾选出售。F9 创建一次性会话；预览与确认分别核对。绝不调用通用批售。
use super::*;
use std::fmt::Write as _;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

pub(super) const PREVIEW: u32 = 92792;
pub(super) const COMMIT: u32 = 92793;
pub(super) const OK: u32 = 92794;
pub(super) const CANCEL: u32 = 92795;
pub(super) const LOCKED: u32 = 92796;
pub(super) const ALLOW: u32 = 92797;
const TTL: Duration = Duration::from_secs(600);
const REQUEST: &str = "vault_request.tsv";

struct Session {
    token: String,
    slot: i32,
    locks: HashSet<u32>,
    snapshot: String,
    created: Instant,
    preview: Option<(String, u32, Instant)>,
}

static SESSION: Mutex<Option<Session>> = Mutex::new(None);

pub(super) fn clear() {
    *SESSION.lock().unwrap_or_else(|e| e.into_inner()) = None;
}

pub(super) fn capture(out: &mut String, chest_start: usize) {
    if ersc_loaded() || !out.contains("## vault-v1\t0\t") || !out.ends_with("## end-vault\n") {
        return;
    }
    let Ok(now) = SystemTime::now().duration_since(UNIX_EPOCH) else { return };
    let token = format!("{}-{}", std::process::id(), now.as_nanos());
    let Ok(g) = (unsafe { GameMan::instance() }) else { return };
    let slot = g.save_slot;
    let Some(locks) = lock_ids(slot) else { return };
    let snapshot = out[chest_start..].to_owned();
    // 旧清单的令牌必定过期。删除失败也不能把它当成本轮清单。
    let _ = fs::remove_file(dir().join(REQUEST));
    let mut head = format!("## sale-v1\t{token}\n");
    for id in &locks { let _ = writeln!(head, "locked\t{id}"); }
    out.insert_str(0, &head);
    *SESSION.lock().unwrap_or_else(|e| e.into_inner()) =
        Some(Session { token, slot, locks, snapshot, created: Instant::now(), preview: None });
}

fn parse(body: &str, token: &str) -> Option<HashSet<u32>> {
    let mut lines = body.lines();
    if lines.next()? != token {
        return None;
    }
    let mut ids = HashSet::new();
    for line in lines {
        let raw = line.parse::<u32>().ok()?;
        if raw >> 28 > 2 || !ids.insert(raw) {
            return None;
        }
    }
    (!ids.is_empty()).then_some(ids)
}

type LockFn = unsafe extern "C" fn(i32, *mut u32, usize, u8) -> i32;

fn lock_fn() -> Option<LockFn> {
    let module = unsafe { GetModuleHandleW(windows::core::w!("dark_lock.dll")) }.ok()?;
    let addr = unsafe { GetProcAddress(module, windows::core::s!("dr_vault_locks_v1")) }? as usize;
    Some(unsafe { std::mem::transmute::<usize, LockFn>(addr) })
}

fn lock_ids(slot: i32) -> Option<HashSet<u32>> {
    let mut ids = vec![0u32; 16384];
    let query = lock_fn()?;
    let len = unsafe { query(slot, ids.as_mut_ptr(), ids.len(), 0) };
    if len < 0 || len as usize > ids.len() { return None; }
    ids.truncate(len as usize);
    Some(ids.into_iter().collect())
}

fn key(raw: u32) -> u32 {
    if raw >> 28 == 0 { raw - raw % 100 } else { raw }
}

fn original_price(cat: u8, id: u32) -> Option<i32> {
    let module = unsafe { GetModuleHandleW(windows::core::w!("dark_core.dll")) }.ok()?;
    let addr = unsafe { GetProcAddress(module, windows::core::s!("dr_vault_price_v1")) }? as usize;
    let price = unsafe { std::mem::transmute::<usize, extern "C" fn(u32, u32) -> i32>(addr) };
    Some(price(cat as u32, id))
}

fn check(s: &Session, body: &str, pgd: &PlayerGameData) -> Option<(Vec<Pick>, u32)> {
    if ersc_loaded() || s.created.elapsed() > TTL || pgd.level == 0 { return None; }
    let ids = parse(body, &s.token)?;
    let chest = pgd.storage.as_ref()?;
    let mut live = String::new();
    dump_list(&mut live, "仓库", chest, &[]);
    live.push_str(&vault_text(pgd)?);
    if live != s.snapshot { return None; }
    let mut seen = HashSet::new();
    for it in chest.items_data.items() {
        let raw = it.item_id.into_inner();
        if ids.contains(&raw) && (!seen.insert(raw) || it.quantity != 1) { return None; }
    }
    if seen != ids { return None; }
    if lock_ids(s.slot)? != s.locks { return None; }
    let equipped = equipped_ids(pgd);
    let mut picks = Vec::new();
    for (idx, e) in chest.items_data.normal_entries().iter().enumerate() {
        let Some(it) = e.as_option() else { continue };
        let raw = it.item_id.into_inner();
        if !ids.contains(&raw) { continue; }
        let cat = it.item_id.category() as u8;
        let pid = it.item_id.param_id();
        let k = sell_key(cat, pid);
        if cat > 2 || !rng_items().contains(&k) || equipped.contains(&raw) { return None; }
        let (rarity, mut price) = rarity_price(cat, pid)?;
        if s.locks.contains(&key(raw)) && price == -1 { price = original_price(cat, k.1)?; }
        if price <= 0 { return None; }
        picks.push(Pick { idx, raw, qty: 1, price: price as u32, cat, rarity });
    }
    if picks.len() != ids.len() { return None; }
    let total = picks.iter().try_fold(0u32, |sum, p| sum.checked_add(p.price))?;
    if pgd.rune_count.checked_add(total)? > MAX_RUNES { return None; }
    picks.sort_by_key(|p| std::cmp::Reverse(p.idx));
    Some((picks, total))
}

fn execute(s: &Session, pgd: &mut PlayerGameData, picks: Vec<Pick>) -> Option<()> {
    let f = remove_item_fn()?;
    let remove = unsafe { std::mem::transmute::<usize, RemoveItemFn>(f) };
    let ptr = place_inv(pgd, 1)?;
    let cap = unsafe { (*ptr).items_data.key_items_capacity };
    let cleanup = lock_fn()?;
    let mut sold_locks = Vec::new();
    let mut done = 0;
    for p in &picks {
        let same = || unsafe {
            (*ptr).items_data.normal_entries().get(p.idx).and_then(|e| e.as_option())
                .is_some_and(|it| it.item_id.into_inner() == p.raw && it.quantity == 1)
        };
        if !same() { break; }
        unsafe { remove(ptr, cap + p.idx as u32, 1) };
        if unsafe { (*ptr).items_data.items().any(|it| it.item_id.into_inner() == p.raw && it.quantity > 0) } {
            break;
        }
        pgd.rune_count = pgd.rune_count.saturating_add(p.price).min(MAX_RUNES);
        if s.locks.contains(&key(p.raw)) { sold_locks.push(p.raw); }
        done += 1;
    }
    if !sold_locks.is_empty() && unsafe { cleanup(s.slot, sold_locks.as_mut_ptr(), sold_locks.len(), 1) } != 0 {
        log("木箱勾选出售：已售锁定标记清理失败，请检查锁定名单");
        return None;
    }
    log(&format!("木箱勾选出售：完成 {done}/{} 件", picks.len()));
    (done == picks.len()).then_some(())
}

pub(super) fn handle(commit: bool, explicit: bool) -> Option<bool> {
    let mut guard = SESSION.lock().unwrap_or_else(|e| e.into_inner());
    let mut s = guard.take()?;
    let path = dir().join(REQUEST);
    if fs::metadata(&path).ok()?.len() > 262144 { return None; }
    let body = fs::read_to_string(&path).ok()?;
    let gdm = unsafe { GameDataMan::instance_mut() }.ok()?;
    let pgd = &mut gdm.main_player_game_data;
    let (picks, total) = check(&s, &body, pgd)?;
    let locked = picks.iter().filter(|p| s.locks.contains(&key(p.raw))).count();
    if commit {
        if explicit != (locked > 0) { return None; }
        let (old, amount, at) = s.preview.take()?;
        if old != body || amount != total || at.elapsed() > Duration::from_secs(60) { return None; }
        fs::remove_file(&path).ok()?;
        return execute(&s, pgd, picks).map(|_| false);
    }
    let publish = confirm_fn()?;
    let n = picks.len();
    let zh: Vec<_> = format!("共{n}件 含锁{locked}件 {total}卢恩").encode_utf16().collect();
    let en: Vec<_> = format!("{n} incl. {locked} locked, {total} runes").encode_utf16().collect();
    unsafe { publish(b'S', 25, zh.as_ptr(), zh.len(), en.as_ptr(), en.len()) };
    s.preview = Some((body, total, Instant::now()));
    *guard = Some(s);
    Some(locked > 0)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn selection() {
        assert_eq!(parse("s\n123\n456\n", "s").unwrap().len(), 2);
        for bad in ["s\n", "x\n123", "s\n1\n1", "s\n-1", "s\n1073741824"] {
            assert!(parse(bad, "s").is_none());
        }
    }
}
