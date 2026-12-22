use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::fs::OpenOptions;
use std::io;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use uuid::Uuid;

const LOCK_FILE: &str = "session.lock";
const SLOT_SIZE_BYTES: u64 = 16 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum SlotState {
    Empty,
    Writing,
    Closed,
    Pinned,
    EvictionBlocked,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiskRingStatus {
    pub session_id: String,
    pub root: PathBuf,
    pub slot_count: usize,
    pub closed_slots: usize,
    pub pinned_slots: usize,
    pub buffered_ms: u64,
    pub free_bytes: u64,
}

#[derive(Debug, Clone)]
pub struct SlotHandle {
    pub index: usize,
    pub generation: u64,
}

#[derive(Debug, Clone)]
struct Slot {
    state: SlotState,
    pins: usize,
    generation: u64,
    start_ms: u64,
    end_ms: u64,
    checksum: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct SessionLock {
    session_id: String,
    pid: u32,
    created_unix_ms: u64,
}

pub struct DiskRing {
    root: PathBuf,
    session_id: String,
    slots: Vec<Slot>,
    slot_paths: Vec<PathBuf>,
    order: VecDeque<usize>,
    slot_size_bytes: u64,
    next_generation: u64,
    lock_file: PathBuf,
}

impl DiskRing {
    pub fn open(
        temp_root: &Path,
        slot_count: usize,
        slot_size_bytes: Option<u64>,
    ) -> io::Result<Self> {
        std::fs::create_dir_all(temp_root)?;
        Self::sweep_orphans(temp_root)?;

        let session_id = Uuid::new_v4().to_string();
        let root = temp_root.join(format!("session-{session_id}"));
        std::fs::create_dir_all(&root)?;

        let lock = SessionLock {
            session_id: session_id.clone(),
            pid: std::process::id(),
            created_unix_ms: unix_ms(),
        };
        let lock_file = root.join(LOCK_FILE);
        std::fs::write(
            &lock_file,
            serde_json::to_vec_pretty(&lock).unwrap_or_else(|_| b"{}".to_vec()),
        )?;

        let slot_size_bytes = slot_size_bytes.unwrap_or(SLOT_SIZE_BYTES);
        let mut slots = Vec::with_capacity(slot_count);
        let mut slot_paths = Vec::with_capacity(slot_count);
        for index in 0..slot_count {
            let path = root.join(format!("slot-{index:04}.gop"));
            let file = OpenOptions::new()
                .read(true)
                .write(true)
                .create(true)
                .open(&path)?;
            file.set_len(slot_size_bytes)?;
            slots.push(Slot {
                state: SlotState::Empty,
                pins: 0,
                generation: 0,
                start_ms: 0,
                end_ms: 0,
                checksum: 0,
            });
            slot_paths.push(path);
        }

        Ok(Self {
            root,
            session_id,
            slots,
            slot_paths,
            order: VecDeque::new(),
            slot_size_bytes,
            next_generation: 1,
            lock_file,
        })
    }

    pub fn open_synthetic(slot_count: usize, slot_size_bytes: u64) -> Self {
        let temp_root = std::env::temp_dir().join(format!("couchcord-ring-{}", Uuid::new_v4()));
        let ring =
            Self::open(&temp_root, slot_count, Some(slot_size_bytes)).expect("synthetic ring");
        ring
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    pub fn session_id(&self) -> &str {
        &self.session_id
    }

    pub fn slot_count(&self) -> usize {
        self.slots.len()
    }

    pub fn acquire_write_slot(&mut self) -> io::Result<SlotHandle> {
        let index = if let Some(index) = self
            .slots
            .iter()
            .position(|slot| slot.state == SlotState::Empty)
        {
            index
        } else {
            let order_index = self
                .order
                .iter()
                .position(|index| self.slots[*index].pins == 0)
                .ok_or_else(|| {
                    io::Error::new(io::ErrorKind::WouldBlock, "all replay slots are pinned")
                })?;
            let index = self
                .order
                .remove(order_index)
                .expect("slot selected from order");
            index
        };

        let generation = self.next_generation;
        self.next_generation = self.next_generation.saturating_add(1);
        self.slots[index].generation = generation;
        self.slots[index].state = SlotState::Writing;
        self.slots[index].pins = 0;
        self.order.push_back(index);
        Ok(SlotHandle { index, generation })
    }

    pub fn commit_closed_gop(
        &mut self,
        handle: SlotHandle,
        packet: &[u8],
        start_ms: u64,
        end_ms: u64,
    ) -> io::Result<()> {
        if self
            .slots
            .get(handle.index)
            .map(|slot| (slot.generation, slot.state))
            != Some((handle.generation, SlotState::Writing))
        {
            return Err(io::Error::new(io::ErrorKind::InvalidData, "stale GOP slot"));
        }
        if end_ms <= start_ms {
            return Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                "invalid GOP time range",
            ));
        }
        if packet.len() as u64 > self.slot_size_bytes {
            return Err(io::Error::new(
                io::ErrorKind::Other,
                "GOP exceeds slot size",
            ));
        }

        let mut file = OpenOptions::new()
            .write(true)
            .open(&self.slot_paths[handle.index])?;
        std::io::Write::write_all(&mut file, packet)?;
        file.set_len(packet.len() as u64)?;
        file.sync_data()?;

        self.slots[handle.index].state = SlotState::Closed;
        self.slots[handle.index].start_ms = start_ms;
        self.slots[handle.index].end_ms = end_ms;
        self.slots[handle.index].checksum = crc32fast::hash(packet);
        Ok(())
    }

    pub fn pin_snapshot(&mut self, duration_ms: u64) -> io::Result<Vec<SlotHandle>> {
        let mut snapshot = Vec::new();
        let available: Vec<usize> = self
            .order
            .iter()
            .copied()
            .filter(|index| {
                matches!(
                    self.slots[*index].state,
                    SlotState::Closed | SlotState::Pinned
                )
            })
            .collect();
        let mut buffered_ms = 0u64;
        for index in available.into_iter().rev() {
            snapshot.push(SlotHandle {
                index,
                generation: self.slots[index].generation,
            });
            self.slots[index].pins = self.slots[index].pins.saturating_add(1);
            self.slots[index].state = SlotState::Pinned;

            let end = self.slots[index].end_ms;
            let start = self.slots[index].start_ms;
            buffered_ms = buffered_ms.saturating_add(end.saturating_sub(start));
            if buffered_ms >= duration_ms {
                break;
            }
        }
        snapshot.reverse();
        Ok(snapshot)
    }

    pub fn unpin(&mut self, handles: &[SlotHandle]) {
        for handle in handles {
            if self.slots.get(handle.index).map(|slot| slot.generation) != Some(handle.generation) {
                continue;
            }
            self.slots[handle.index].pins = self.slots[handle.index].pins.saturating_sub(1);
            if self.slots[handle.index].pins == 0
                && matches!(self.slots[handle.index].state, SlotState::Pinned)
            {
                self.slots[handle.index].state = SlotState::Closed;
            }
        }
    }

    pub fn read_slot(&self, handle: &SlotHandle) -> io::Result<Vec<u8>> {
        if self.slots.get(handle.index).map(|slot| slot.generation) != Some(handle.generation) {
            return Err(io::Error::new(io::ErrorKind::InvalidData, "stale GOP slot"));
        }
        std::fs::read(&self.slot_paths[handle.index])
    }

    pub fn slot_range(&self, handle: &SlotHandle) -> io::Result<(u64, u64)> {
        let slot = self
            .slots
            .get(handle.index)
            .filter(|slot| slot.generation == handle.generation)
            .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "stale GOP slot"))?;
        Ok((slot.start_ms, slot.end_ms))
    }

    pub fn status(&self) -> DiskRingStatus {
        let closed_slots = self
            .slots
            .iter()
            .filter(|slot| matches!(slot.state, SlotState::Closed | SlotState::Pinned))
            .count();
        let pinned_slots = self.slots.iter().filter(|slot| slot.pins > 0).count();
        let buffered_ms = self
            .order
            .iter()
            .filter_map(|index| {
                let slot = &self.slots[*index];
                if slot.state == SlotState::Closed || slot.state == SlotState::Pinned {
                    Some(slot.end_ms.saturating_sub(slot.start_ms))
                } else {
                    None
                }
            })
            .sum();
        DiskRingStatus {
            session_id: self.session_id.clone(),
            root: self.root.clone(),
            slot_count: self.slots.len(),
            closed_slots,
            pinned_slots,
            buffered_ms,
            free_bytes: disk_free_bytes(&self.root).unwrap_or(0),
        }
    }

    pub fn preflight_export(&self, bytes: u64) -> io::Result<()> {
        let free = disk_free_bytes(&self.root).unwrap_or(0);
        if free.saturating_sub(bytes) < 512 * 1024 * 1024 {
            return Err(io::Error::new(
                io::ErrorKind::StorageFull,
                "not enough disk space for replay export",
            ));
        }
        Ok(())
    }

    pub fn shutdown(mut self) -> io::Result<()> {
        for handle in self.slots.iter_mut() {
            handle.state = SlotState::Empty;
        }
        let _ = std::fs::remove_file(&self.lock_file);
        std::fs::remove_dir_all(&self.root)
    }

    fn sweep_orphans(temp_root: &Path) -> io::Result<()> {
        let entries = match std::fs::read_dir(temp_root) {
            Ok(entries) => entries,
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(()),
            Err(error) => return Err(error),
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_dir() {
                continue;
            }
            let lock_path = path.join(LOCK_FILE);
            let lock = std::fs::read(&lock_path)
                .ok()
                .and_then(|raw| serde_json::from_slice::<SessionLock>(&raw).ok());
            let stale = match lock {
                Some(lock) => !process_is_alive(lock.pid),
                None => true,
            };
            if stale {
                let _ = std::fs::remove_dir_all(path);
            }
        }
        Ok(())
    }
}

fn unix_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or(Duration::ZERO)
        .as_millis() as u64
}

#[cfg(target_os = "windows")]
fn process_is_alive(pid: u32) -> bool {
    use std::os::windows::process::CommandExt;
    let output = std::process::Command::new("tasklist")
        .args(["/FI", &format!("PID eq {}", pid), "/FO", "CSV", "/NH"])
        .creation_flags(0x0800_0000)
        .output();
    output
        .map(|out| {
            let text = String::from_utf8_lossy(&out.stdout).to_ascii_lowercase();
            text.contains(&pid.to_string()) && !text.contains("no tasks")
        })
        .unwrap_or(false)
}

#[cfg(not(target_os = "windows"))]
fn process_is_alive(pid: u32) -> bool {
    let result = std::process::Command::new("kill")
        .arg("-0")
        .arg(pid.to_string())
        .output();
    result.map(|out| out.status.success()).unwrap_or(false)
}

fn disk_free_bytes(path: &Path) -> io::Result<u64> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::ffi::OsStrExt;
        use windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;

        let mut absolute = path.as_os_str().encode_wide().collect::<Vec<_>>();
        absolute.push(0);
        let mut free = 0u64;
        let ok = unsafe {
            GetDiskFreeSpaceExW(
                absolute.as_ptr(),
                &mut free,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
            )
        };
        if ok == 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(free)
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = path;
        Ok(usize::MAX as u64)
    }
}

#[cfg(test)]
mod tests {
    use super::DiskRing;

    #[test]
    fn synthetic_gop_ring_recycles_slots() {
        let mut ring = DiskRing::open_synthetic(3, 1024);
        for index in 0..4 {
            let handle = ring.acquire_write_slot().expect("available write slot");
            let packet = vec![index as u8; 128];
            ring.commit_closed_gop(
                handle,
                &packet,
                index as u64 * 2000,
                (index as u64 + 1) * 2000,
            )
            .expect("commit synthetic GOP");
        }
        assert_eq!(ring.status().slot_count, 3);
        assert_eq!(ring.status().closed_slots, 3);
    }

    #[test]
    fn snapshot_pins_slots_against_eviction() {
        let mut ring = DiskRing::open_synthetic(3, 1024);
        for index in 0..3 {
            let handle = ring.acquire_write_slot().expect("available write slot");
            ring.commit_closed_gop(
                handle,
                &[index as u8; 128],
                index as u64 * 2000,
                (index as u64 + 1) * 2000,
            )
            .expect("commit synthetic GOP");
        }
        let handles = ring.pin_snapshot(4000).expect("pin snapshot");
        assert_eq!(handles.len(), 2);
        assert_eq!(ring.status().pinned_slots, 2);

        ring.unpin(&handles);
        assert_eq!(ring.status().pinned_slots, 0);
    }

    #[test]
    fn stale_slot_handle_is_rejected() {
        let mut ring = DiskRing::open_synthetic(2, 1024);
        let stale = ring.acquire_write_slot().expect("available write slot");
        ring.commit_closed_gop(stale.clone(), &[1, 2, 3], 0, 2000)
            .expect("first commit");
        for _ in 0..2 {
            let handle = ring.acquire_write_slot().expect("available write slot");
            ring.commit_closed_gop(handle, &[8], 2000, 4000)
                .expect("reuse commit");
        }
        let result = ring.commit_closed_gop(stale, &[9, 9], 2000, 4000);
        assert!(result.is_err());
    }

    #[test]
    fn pinned_slots_cannot_be_recycled_until_export_releases_them() {
        let mut ring = DiskRing::open_synthetic(1, 1024);
        let handle = ring.acquire_write_slot().expect("available write slot");
        ring.commit_closed_gop(handle, &[1, 2, 3], 0, 2000)
            .expect("commit synthetic GOP");
        let pins = ring.pin_snapshot(2000).expect("pin snapshot");

        assert!(ring.acquire_write_slot().is_err());
        ring.unpin(&pins);
        assert!(ring.acquire_write_slot().is_ok());
    }
}
