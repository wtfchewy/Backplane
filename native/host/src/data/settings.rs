//! Settings over data/1 (docs/PHONE-DATA.md, "Settings"): the desktop's own pages (present/settings.rs), for a client with no presenter session of its own.
//! `settings.view {page?, drafts?}` → `{pages, page, drafts}`: the menu (each page's title, group and search words) and one page's rows.
//! `settings.act {action, value, drafts?, page?, name?, secret?}` → the same, after the press. `drafts` is what the person has typed and which folds or
//! confirmations are open (`@f.<field>`, `@kinstall`…): the client keeps it and sends it back, the hub keeps nothing. The requests a press makes run as this
//! connection, so the enterprise policy checks each one; the first refusal comes back as `error`.
use super::*;
use crate::present::settings as st;

const PAGE: &str = "@settings.page";

fn session(drafts: &Value) -> Value { json!({"rid": 1, "drafts": drafts, "open": {"settings": true}}) }

/// What the client sent back, its nulls dropped: a null draft is "never touched" (the saved value shows).
fn drafts_of(p: &Value) -> Value {
    let mut d = p.get("drafts").and_then(Value::as_object).cloned().unwrap_or_default();
    d.retain(|_, v| !v.is_null());
    if let Some(page) = p.get("page").and_then(Value::as_str) { d.insert(PAGE.into(), json!(page)); }
    Value::Object(d)
}

/// The menu and the page `drafts` is on, as `settings.view` answers them.
fn draw(state: &crate::state::State, info: &Value, drafts: &Value) -> Value {
    let mut menu = drafts.clone(); menu[PAGE] = json!("");
    let pages: Vec<Value> = st::view(state, &session(&menu), info)["rows"].as_array().into_iter().flatten().map(|r| {
        let id = r["buttons"][0]["value"].as_str().unwrap_or("");
        json!({"id": id, "title": r["label"], "group": r["group"], "words": r["words"], "notes": r["notes"], "also": r["also"], "aka": r["aka"]})
    }).collect();
    let on = st::page(&session(drafts)).to_string();
    let page = if on.is_empty() { Value::Null } else {
        let mut rows = st::view(state, &session(drafts), info)["rows"].as_array().cloned().unwrap_or_default();
        let top = if rows.is_empty() { Value::Null } else { rows.remove(0) };
        // the desktop draws this page as a card of its own; the same rows the phones show stand for it here
        if on == "enterprise" { rows = crate::net::enterprise_hub::rows(info, &|k| s(drafts, &format!("@f.{k}")).to_string()); }
        json!({"id": on, "title": top["label"], "subtitle": top["note"], "rows": rows})
    };
    json!({"pages": pages, "page": page, "drafts": drafts})
}

fn answer(hub: &Arc<Hub>, drafts: &Value) -> Result<Value, Value> {
    let mut info = hub.info_now();
    info["client"] = json!({"kind": "desktop", "os": hub.cfg.os});
    crate::statehost::policies().and_then(|p| p.with_state(|s| draw(s, &info, drafts))).ok_or_else(|| err("the hub is starting"))
}

/// A vault box's Save as the request it is (the desktop's `save_request`): a sign-in's line, an API key, else a named secret.
fn save_request(packed: &str, typed: &str, secret: &str) -> Result<(&'static str, Value), &'static str> {
    let (typed, secret) = (typed.trim(), secret.trim());
    let field = if packed == "@signin-sync" { "sicode" } else if packed.starts_with("@signin\u{1f}") || packed.starts_with("@signin-key\u{1f}") { "sikeys" } else { "" };
    if !field.is_empty() {
        if secret.is_empty() { return Err("Type it first.") }
        return Ok(("machines.page.act", json!({"action": "secret-save", "value": packed, "fields": {field: secret}})));
    }
    let key = packed.strip_prefix("@apikey\u{1f}");
    let mut parts = key.unwrap_or(packed).split('\u{1f}');
    let saved = parts.next().unwrap_or("").trim();
    let name = if typed.is_empty() { saved } else { typed };
    if name.is_empty() { return Err(if key.is_some() { "Name the key first." } else { "Name the secret first." }) }
    if secret.is_empty() { return Err(if key.is_some() { "Paste the key first." } else { "Paste the secret first." }) }
    if key.is_some() { return Ok(("bots.voice", json!({"op": "api-add", "name": name, "value": secret}))) }
    Ok(("secret.set", json!({"name": name, "purpose": parts.next().unwrap_or(""), "thread": parts.next().unwrap_or(""), "value": secret})))
}

pub async fn call(hub: &Arc<Hub>, c: &mut Conn, m: &str, p: &Value) -> Result<Value, Value> {
    let mut drafts = drafts_of(p);
    if m == "settings.view" { return answer(hub, &drafts) }
    let (action, value) = (s(p, "action"), s(p, "value"));
    let mut asks: Vec<(String, Value)> = vec![];
    if action == "secret-save" {
        let (m, q) = save_request(value, s(p, "name"), s(p, "secret")).map_err(err)?;
        asks.push((m.into(), q));
    } else {
        // these change the pairing registry here, with no request of their own for the policy to check
        if action.starts_with("device-") { crate::enterprise::policy::check_rpc(&hub.cfg.home, "devices.page.act", &json!({"action": action, "value": value})).map_err(|e| err(e.to_string()))?; }
        let mut sess = session(&drafts);
        let Some(o) = st::act("", &sess, action, value) else { return Err(err("unknown settings action")) };
        crate::session::patch::merge(&mut sess, &o.patch);
        drafts = drafts_of(&sess);
        for cmd in &o.cmds {
            let Ok(r) = serde_json::from_str::<Value>(cmd["text"].as_str().unwrap_or("")) else { continue };
            if let Some(m) = r["m"].as_str() { asks.push((m.into(), r["p"].clone())) }
        }
    }
    let mut refused = String::new();
    for (m, q) in asks {
        // `bots.voice` and the page acts answer ok:true with the reason inside their result
        let why = match rpc(hub, c, &m, q).await {
            Ok(r) => r["result"]["error"].as_str().unwrap_or("").to_string(),
            Err(e) => e["message"].as_str().or(e.as_str()).unwrap_or("The hub refused that.").to_string(),
        };
        if refused.is_empty() { refused = why; }
    }
    if action == "secret-save" && refused.is_empty() { for k in ["@f.kname", "@f.sname", "@key.err", "@secret.err"] { drafts.as_object_mut().map(|d| d.remove(k)); } }
    let mut out = answer(hub, &drafts)?;
    if !refused.is_empty() { out["error"] = json!(refused); }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn the_menu_lists_every_page_and_a_page_comes_with_its_title_and_rows() {
        let state = crate::state::State::default();
        let v = draw(&state, &json!({}), &json!({}));
        let ids: Vec<&str> = v["pages"].as_array().unwrap().iter().filter_map(|p| p["id"].as_str()).collect();
        assert_eq!(ids, st::PAGES.iter().map(|(id, _)| *id).collect::<Vec<_>>());
        assert!(v["page"].is_null());
        let v = draw(&state, &json!({}), &drafts_of(&json!({"page": "general"})));
        assert_eq!((v["page"]["id"].as_str(), v["page"]["title"].as_str()), (Some("general"), Some("General")));
        let rows = v["page"]["rows"].as_array().unwrap();
        assert!(rows.len() > 5 && rows.iter().all(|r| r["buttons"].as_array().is_none_or(|b| b.iter().all(|b| b["action"] != "settings-page"))), "the way back is the client's own: {rows:?}");
    }
    #[test] fn every_choice_a_page_offers_is_one_the_page_can_show_as_chosen() {
        let mut state = crate::state::State::default();
        for k in ["voice.always", "voice.eot.jev"] { state.apply(&json!({"$":"SettingSet","key":k,"value":"on","at":1})); } // their further rows
        let mut lost: Vec<String> = vec![];
        for (id, _) in st::PAGES {
            let v = draw(&state, &json!({}), &drafts_of(&json!({"page": id})));
            for b in v["page"]["rows"].as_array().unwrap().iter().flat_map(|r| r["buttons"].as_array().into_iter().flatten()).filter(|b| b["action"] == "setting")
                .chain(v["page"]["rows"].as_array().unwrap().iter().filter(|r| r["select"]["action"] == "setting").flat_map(|r| r["select"]["options"].as_array().into_iter().flatten())) {
                let key = b["value"].as_str().unwrap_or("").split('=').next().unwrap_or("").to_string();
                if !crate::state::fam::policy::lean_keeps(&key) && !lost.contains(&key) { lost.push(key) }
            }
        }
        assert!(lost.is_empty(), "saved, but the page reads them as never set: {lost:?}");
    }
    #[test] fn the_enterprise_page_has_the_sign_in_rows() {
        let v = draw(&crate::state::State::default(), &json!({}), &drafts_of(&json!({"page": "enterprise", "drafts": {"@f.ent_org": "acme"}})));
        let rows = v["page"]["rows"].as_array().unwrap();
        assert_eq!(rows[0]["buttons"][0]["action"], "enterprise-login");
        assert!(rows.iter().flat_map(|r| r["fields"].as_array().into_iter().flatten()).any(|f| f["name"] == "ent_org" && f["value"] == "acme"), "what is typed stays: {rows:?}");
    }
    #[test] fn a_draft_never_touched_is_dropped_and_the_page_asked_for_wins() {
        assert_eq!(drafts_of(&json!({"page":"voice","drafts":{"@settings.page":"general","@f.kpath":null,"@f.x":"1"}})), json!({"@settings.page":"voice","@f.x":"1"}));
    }
    #[test] fn a_vault_box_is_saved_by_its_own_request_and_never_without_a_value() {
        assert_eq!(save_request("@apikey\u{1f}openai", "", " sk-1 ").unwrap(), ("bots.voice", json!({"op":"api-add","name":"openai","value":"sk-1"})));
        assert_eq!(save_request("@signin-sync", "", "C#S\n").unwrap(), ("machines.page.act", json!({"action":"secret-save","value":"@signin-sync","fields":{"sicode":"C#S"}})));
        assert_eq!(save_request("tok\u{1f}why\u{1f}t1", "", "v").unwrap(), ("secret.set", json!({"name":"tok","purpose":"why","thread":"t1","value":"v"})));
        assert!(save_request("@apikey\u{1f}", "", "v").is_err() && save_request("tok", "", " ").is_err());
    }
}
