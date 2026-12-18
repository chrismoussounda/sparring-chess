use std::net::{Ipv4Addr, TcpListener};
use std::path::Path;

use crate::error::{Context, Result};

/// A port the system says is free now; another program could still take it before we bind it.
pub fn free_port() -> Result<u16> {
    let [port] = free_ports()?;
    Ok(port)
}

/// `N` different free ports: held together while they are picked, since a port released right
/// away can be handed out again.
pub fn free_ports<const N: usize>() -> Result<[u16; N]> {
    let listeners = (0..N)
        .map(|_| TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).context(|| "no free port".into()))
        .collect::<Result<Vec<_>>>()?;
    let mut ports = [0; N];
    for (port, listener) in ports.iter_mut().zip(&listeners) {
        *port = listener
            .local_addr()
            .context(|| "no free port".into())?
            .port();
    }
    Ok(ports)
}

/// The port saved in `file` while it is free, else a new one saved there. The web app's storage
/// belongs to its origin, port included, so a new port starts it empty.
pub fn sticky_port(file: &Path) -> Result<u16> {
    let saved = std::fs::read_to_string(file)
        .ok()
        .and_then(|text| text.trim().parse::<u16>().ok())
        .filter(|&port| port != 0 && TcpListener::bind((Ipv4Addr::LOCALHOST, port)).is_ok());
    if let Some(port) = saved {
        return Ok(port);
    }
    let port = free_port()?;
    std::fs::write(file, port.to_string())
        .context(|| format!("cannot write {}", file.display()))?;
    Ok(port)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gives_a_port_that_can_be_bound() {
        let port = free_port().unwrap();
        assert_ne!(port, 0);
        TcpListener::bind((Ipv4Addr::LOCALHOST, port)).unwrap();
    }

    #[test]
    fn gives_different_ports() {
        let ports = free_ports::<8>().unwrap();
        let mut unique = ports.to_vec();
        unique.sort_unstable();
        unique.dedup();
        assert_eq!(unique.len(), 8);
    }

    #[test]
    fn keeps_the_saved_port_while_it_is_free() {
        let dir = std::env::temp_dir().join(format!("sparring-port-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("api-port");
        let _ = std::fs::remove_file(&file);

        let first = sticky_port(&file).unwrap();
        assert_eq!(std::fs::read_to_string(&file).unwrap(), first.to_string());
        assert_eq!(sticky_port(&file).unwrap(), first);

        let taken = TcpListener::bind((Ipv4Addr::LOCALHOST, first)).unwrap();
        let second = sticky_port(&file).unwrap();
        assert_ne!(second, first);
        assert_eq!(std::fs::read_to_string(&file).unwrap(), second.to_string());
        drop(taken);
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
