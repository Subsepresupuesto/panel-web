"""Genera el hash de un acceso (usuario + contraseña) para el Worker del sitio.

Uso:
    cd scraper
    python -m monitoreo.hash_clave <usuario>      (pide la contraseña sin mostrarla)

El hash es  sha256("monitoreo-prensa-zona-oeste|<usuario>|<contraseña>")  con el
usuario en minúsculas. La contraseña nunca se guarda: su hash va en el secret
PANEL_USUARIOS del Worker del sitio (Cloudflare), que valida el acceso en el
servidor. No se publica en ningún archivo.
"""

from __future__ import annotations

import hashlib
import sys

_SALT = "monitoreo-prensa-zona-oeste"


def hash_de(usuario: str, clave: str) -> str:
    usuario = usuario.strip().lower()
    return hashlib.sha256(f"{_SALT}|{usuario}|{clave}".encode("utf-8")).hexdigest()


def main() -> int:
    # Forma recomendada: solo el usuario; la contraseña se pide sin mostrarla y
    # no queda en el historial de la terminal.
    if len(sys.argv) == 2 and sys.argv[1].strip():
        import getpass

        clave = getpass.getpass("Contraseña (no se muestra): ")
        if not clave or clave != getpass.getpass("Repetila: "):
            print("Las contraseñas no coinciden o están vacías.", file=sys.stderr)
            return 1
    elif len(sys.argv) == 3 and sys.argv[1] and sys.argv[2]:
        clave = sys.argv[2]
    else:
        print("Uso: python -m monitoreo.hash_clave <usuario>", file=sys.stderr)
        return 2
    usuario = sys.argv[1].strip().lower()
    h = hash_de(usuario, clave)
    print()
    print("Agregá este hash al secret PANEL_USUARIOS del Worker del sitio (separado por coma):")
    print()
    print(f"  {h}   ({usuario})")
    print()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
