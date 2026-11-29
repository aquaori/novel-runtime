# RC security review (internal)

Reviewed boundaries: renderer sandbox/context isolation, CSP, allowlisted IPC, denied navigation/windows and permissions; official OAuth loopback with PKCE/state/nonce; OS-protected credential storage; no credentials in logical archives; fixed restore tables and parameterized SQL; path-safe branch names including case collision checks; author approval/revision CAS for canonical mutations; exact evidence checks; request and response size bounds.

Residual risks: plaintext manuscript/archives, untrusted imported text can influence model outputs, model findings cannot prove semantic truth, local embedding service is separately trusted, dependency and OS-specific security behavior require independent assessment. This is an engineering checklist, not a penetration test or a third-party audit.
