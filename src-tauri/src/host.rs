//! Mesures système transmises aux fonds animés : batterie, application plein
//! écran, charge et température du CPU et du GPU, état thermique, mémoire et
//! inactivité. Les fenêtres appliquent ensuite les règles de pause réglées
//! par l'utilisateur ; aucune mesure n'est envoyée hors de l'appareil.

use serde::Serialize;
use std::sync::Mutex;
use sysinfo::{Components, Gpus, Pid, ProcessRefreshKind, ProcessesToUpdate, System};
use tauri::{AppHandle, Manager};

#[derive(Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HostState {
    pub on_battery: bool,
    pub fullscreen: bool,
    /// Charge CPU globale, 0–100.
    pub cpu_load: Option<f32>,
    pub cpu_temp: Option<f32>,
    pub gpu_load: Option<f32>,
    pub gpu_temp: Option<f32>,
    /// macOS : 0 nominal, 1 correct, 2 sérieux, 3 critique.
    pub thermal: Option<u8>,
    /// Mémoire résidente de Winterlight et de ses processus WebView, en Mio.
    pub memory_mb: Option<u64>,
    pub idle_seconds: Option<f64>,
}

impl HostState {
    /// Changement significatif (évite de réveiller les fenêtres pour du bruit).
    fn differs(&self, other: &HostState) -> bool {
        let far = |a: Option<f32>, b: Option<f32>, step: f32| match (a, b) {
            (Some(a), Some(b)) => (a - b).abs() >= step,
            (a, b) => a.is_some() != b.is_some(),
        };
        self.on_battery != other.on_battery
            || self.fullscreen != other.fullscreen
            || self.thermal != other.thermal
            || far(self.cpu_load, other.cpu_load, 5.0)
            || far(self.gpu_load, other.gpu_load, 5.0)
            || far(self.cpu_temp, other.cpu_temp, 2.0)
            || far(self.gpu_temp, other.gpu_temp, 2.0)
            || far(self.memory_mb.map(|v| v as f32), other.memory_mb.map(|v| v as f32), 32.0)
    }
}

#[derive(Default)]
struct Latest(Mutex<HostState>);

pub fn current(app: &AppHandle) -> HostState {
    app.try_state::<Latest>()
        .and_then(|latest| latest.0.lock().ok().map(|state| state.clone()))
        .unwrap_or_default()
}

#[tauri::command]
pub fn get_host_state(app: AppHandle) -> HostState {
    current(&app)
}

fn classify(label: &str) -> Option<bool> {
    let label = label.to_ascii_lowercase();
    if ["gpu", "amdgpu", "nouveau", "radeon", "edge", "junction"].iter().any(|k| label.contains(k)) {
        Some(true)
    } else if ["cpu", "package", "tctl", "tdie", "coretemp", "k10temp", "core "].iter().any(|k| label.contains(k)) {
        Some(false)
    } else {
        None
    }
}

/// NVIDIA (Windows, Linux) : température et charge via nvidia-smi s'il est installé.
fn nvidia() -> Option<(f32, f32)> {
    let mut command = std::process::Command::new("nvidia-smi");
    command.args(["--query-gpu=temperature.gpu,utilization.gpu", "--format=csv,noheader,nounits"]);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000);
    }
    let output = command.output().ok()?;
    let text = String::from_utf8_lossy(&output.stdout);
    let mut values = text.lines().next()?.split(',').map(|v| v.trim().parse::<f32>().ok());
    Some((values.next()??, values.next()??))
}

struct Sampler {
    system: Option<System>,
    components: Option<Components>,
    gpus: Option<Gpus>,
    has_nvidia: bool,
    /// Dernière mesure nvidia-smi (processus lancé au plus toutes les 30 s).
    nvidia_last: Option<(f32, f32)>,
    tick: u32,
}

/// Cadences des mesures, en cycles de 3 s. L'inventaire de tous les processus (mémoire) et le lancement de
/// nvidia-smi sont les mesures les plus coûteuses, surtout sous Windows : ils n'ont pas besoin d'être
/// aussi fréquents que la charge CPU (la mémoire n'alimente que le palier de réduction, évalué toutes les 15 s).
const SENSORS_EVERY: u32 = 2; // températures et charge GPU : 6 s
const MEMORY_EVERY: u32 = 5; // mémoire du processus et de ses descendants : 15 s
const NVIDIA_EVERY: u32 = 10; // nvidia-smi : 30 s

fn due(tick: u32, every: u32) -> bool {
    tick % every == 1 % every
}

impl Sampler {
    fn new() -> Self {
        let mut system = System::new().ok();
        if let Some(system) = system.as_mut() {
            system.refresh_cpu_usage();
        }
        Self {
            system,
            components: Components::new_with_refreshed_list().ok(),
            gpus: Gpus::new_with_refreshed_list().ok(),
            has_nvidia: false,
            nvidia_last: None,
            tick: 0,
        }
    }

    fn memory(&mut self) -> Option<u64> {
        let system = self.system.as_mut()?;
        system.refresh_processes_specifics(
            ProcessesToUpdate::All,
            true,
            ProcessRefreshKind::nothing().with_memory(),
        );
        let me = Pid::from_u32(std::process::id());
        let processes = system.processes();
        // Descendants directs et indirects (WebView2, WebKitGTK).
        let mut family = vec![me];
        let mut index = 0;
        while index < family.len() {
            let parent = family[index];
            family.extend(processes.iter().filter(|(_, p)| p.parent() == Some(parent)).map(|(pid, _)| *pid));
            index += 1;
            if family.len() > 64 {
                break;
            }
        }
        let bytes: u64 = family.iter().filter_map(|pid| processes.get(pid)).map(|p| p.memory()).sum();
        (bytes > 0).then_some(bytes / (1024 * 1024))
    }

    fn sample(&mut self, app: &AppHandle, previous: &HostState, need_idle: bool) -> HostState {
        self.tick = self.tick.wrapping_add(1);
        let slow = due(self.tick, SENSORS_EVERY);
        let cpu_load = self.system.as_mut().map(|system| {
            system.refresh_cpu_usage();
            system.global_cpu_usage()
        });
        if self.tick == 1 {
            self.nvidia_last = nvidia();
            self.has_nvidia = self.nvidia_last.is_some();
        }
        let mut state = HostState {
            on_battery: crate::desktop::on_battery(),
            fullscreen: crate::desktop::fullscreen_app(app),
            cpu_load,
            thermal: crate::desktop::thermal_state(),
            idle_seconds: if need_idle { crate::desktop::idle_seconds() } else { None },
            ..previous.clone()
        };
        if slow {
            let (mut cpu, mut gpu): (Option<f32>, Option<f32>) = (None, None);
            if let Some(components) = self.components.as_mut() {
                components.refresh(false);
            }
            for component in self.components.iter().flat_map(|c| c.iter()) {
                let Some(value) = component.temperature().filter(|t| t.is_finite() && *t > 0.0) else { continue };
                match classify(component.label()) {
                    Some(true) => gpu = Some(gpu.map_or(value, |g| g.max(value))),
                    Some(false) => cpu = Some(cpu.map_or(value, |c| c.max(value))),
                    None => {}
                }
            }
            let mut gpu_load = None;
            if let Some(gpus) = self.gpus.as_mut() {
                gpus.refresh(false);
                gpu_load = gpus.iter().filter_map(|g| g.usage()).fold(None, |acc: Option<f32>, v| Some(acc.map_or(v, |a| a.max(v))));
            }
            if self.has_nvidia {
                if due(self.tick, NVIDIA_EVERY) || self.nvidia_last.is_none() {
                    self.nvidia_last = nvidia();
                }
                if let Some((temp, load)) = self.nvidia_last {
                    gpu = Some(gpu.map_or(temp, |g| g.max(temp)));
                    gpu_load = Some(gpu_load.map_or(load, |g| g.max(load)));
                }
            }
            state.cpu_temp = cpu;
            state.gpu_temp = gpu;
            state.gpu_load = gpu_load;
        }
        if due(self.tick, MEMORY_EVERY) {
            state.memory_mb = self.memory();
        }
        state
    }
}

pub fn spawn_watch(app: AppHandle) {
    app.manage(Latest::default());
    std::thread::Builder::new()
        .name("winterlight-systeme".into())
        .spawn(move || {
            let mut sampler = Sampler::new();
            let mut sent = HostState::default();
            let mut first = true;
            loop {
                std::thread::sleep(std::time::Duration::from_secs(3));
                let need_idle = crate::screensaver::needs_idle(&app);
                let state = sampler.sample(&app, &current(&app), need_idle);
                if let Some(latest) = app.try_state::<Latest>() {
                    if let Ok(mut slot) = latest.0.lock() {
                        *slot = state.clone();
                    }
                }
                crate::screensaver::on_host_state(&app, &state);
                if first || state.differs(&sent) {
                    first = false;
                    sent = state.clone();
                    let payload = serde_json::to_string(&state).unwrap_or_else(|_| "{}".into());
                    let script = format!("window.__winterlightHostState?.({payload})");
                    for window in crate::desktop::wallpaper_windows(&app) {
                        let _ = window.eval(&script);
                    }
                    for window in crate::screensaver::windows(&app) {
                        let _ = window.eval(&script);
                    }
                    crate::notify_main(&app, "host", &serde_json::to_value(&state).unwrap_or_default());
                }
            }
        })
        .expect("Thread de surveillance du système");
}

#[cfg(test)]
mod tests {
    use super::{classify, due, MEMORY_EVERY, NVIDIA_EVERY, SENSORS_EVERY};

    #[test]
    fn expensive_samples_are_spaced_out() {
        let count = |every| (1..=30u32).filter(|tick| due(*tick, every)).count();
        assert_eq!(count(SENSORS_EVERY), 15);
        assert_eq!(count(MEMORY_EVERY), 6);
        assert_eq!(count(NVIDIA_EVERY), 3);
        // Première mesure dès le premier cycle, quelle que soit la cadence.
        assert!(due(1, SENSORS_EVERY) && due(1, MEMORY_EVERY) && due(1, NVIDIA_EVERY));
        assert!(!due(2, MEMORY_EVERY));
    }

    #[test]
    fn sensors_are_classified() {
        assert_eq!(classify("amdgpu edge"), Some(true));
        assert_eq!(classify("GPU MTR Temp Sensor1"), Some(true));
        assert_eq!(classify("coretemp Package id 0"), Some(false));
        assert_eq!(classify("k10temp Tctl"), Some(false));
        assert_eq!(classify("nvme Composite"), None);
    }
}
