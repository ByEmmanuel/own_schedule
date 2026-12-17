#!/usr/bin/env python3
"""horaria.py - extractor de la oferta academica de LEO (Universidad de Guadalajara).

Uso rapido:
    read -rs LEO_COOKIE && export LEO_COOKIE     # tu propia sesion (ver README)
    python horaria.py --ciclo 2026B                    # todas las carreras del centro (por defecto)
    python horaria.py --ciclo 2026B --carrera ICOM     # solo una carrera

Modo sin red (usa un JSON que guardaste desde las DevTools de tu navegador):
    python horaria.py --input respuesta.json --ciclo 2026B

Principios (ver README):
  * Solo se usa TU sesion, tomada de la variable de entorno LEO_COOKIE.
    Nunca se automatiza el login ni se intenta pasar CAPTCHAs.
  * Ritmo amable: pausa >= 1 s entre peticiones, User-Agent honesto, sin
    reintentos automaticos ante 401/403/429.
  * Todo lo descargado es DATO: se limpia, se acota y nunca se interpreta.
"""
from __future__ import annotations

import argparse
import csv
import json
import os
import re
import shutil
import sys
import time
import unicodedata
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

VERSION = "0.1.0"
API_BASE_DEFAULT = "https://leo.udg.mx/api/web"
# "Servicios" del gateway de LEO (se encontraron leyendo el JS publico de la app).
SERVICIOS = {
    "programas": "9-f3016e33-62c9-3d92-94d4-aeeb584f507f/v1",
    "ofertas": "7-9cbb4101-9365-3764-851a-f52f28396bc8/v1",
    "materias": "6-309ad542-8df8-3770-a94e-143af263b7d8/v1",
}
USER_AGENT = (
    f"Leo-Scrapper/{VERSION} (herramienta personal de un alumno; "
    "consulta de oferta academica; ritmo lento)"
)
PAUSA_MINIMA = 1.0
TIMEOUT_OFERTA = 180  # la app web usa 180 s para este POST
TIMEOUT_DEFECTO = 60

MX_TZ = timezone(timedelta(hours=-6))  # Mexico central, sin horario de verano desde 2022
ORDEN_DIAS = ["LUN", "MAR", "MIE", "JUE", "VIE", "SAB", "DOM"]
_LETRA_DIA = {"L": "LUN", "M": "MAR", "I": "MIE", "J": "JUE", "V": "VIE", "S": "SAB", "D": "DOM"}
_PARTICULAS = {"de", "del", "la", "las", "los", "el", "y", "e", "da", "di", "van", "von"}
_SIN_PROFESOR = {"", "POR ASIGNAR", "SIN ASIGNAR", "NO ASIGNADO", "POR DEFINIR", "STAFF", "NA", "N/A", "-"}
# Campos que consume el normalizador (el resto se reporta en meta.campos_no_usados).
_CAMPOS_USADOS = {
    "crn", "idmateria", "descmateria", "idprograma", "descarrera",
    "cupos", "cupodisponibl", "profesores", "horarios",
}


# --------------------------------------------------------------------------- errores
class ErrorLeo(Exception):
    """Error con mensaje listo para mostrar al usuario."""

    codigo_salida = 1


class ErrorUso(ErrorLeo):
    codigo_salida = 2


class ErrorSesion(ErrorLeo):
    codigo_salida = 3


# --------------------------------------------------------------------------- limpieza
_CTRL = re.compile(r"[\x00-\x1f\x7f-\x9f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]")


def sin_acentos(texto: str) -> str:
    nfd = unicodedata.normalize("NFD", texto)
    return "".join(c for c in nfd if unicodedata.category(c) != "Mn")


def limpiar_texto(valor, maxlen: int = 200) -> str:
    """Convierte a texto plano seguro: sin caracteres de control, espacios colapsados y acotado.

    No elimina '<' ni '&': el contenido es un DATO y se escapa al mostrarlo (la web usa textContent).
    """
    if valor is None:
        return ""
    t = unicodedata.normalize("NFC", str(valor))
    t = _CTRL.sub(" ", t)
    t = re.sub(r"\s+", " ", t).strip()
    return t[:maxlen]


def nombre_propio(valor) -> str:
    """'GARCIA LOPEZ, JUAN DE DIOS' -> 'Garcia Lopez, Juan de Dios' (no reordena apellidos)."""
    t = limpiar_texto(valor, 120)
    if not t:
        return ""
    salida = []
    for i, palabra in enumerate(t.split(" ")):
        bajas = palabra.lower()
        if i > 0 and bajas in _PARTICULAS:
            salida.append(bajas)
        else:
            salida.append(re.sub(r"[^\W\d_]+", lambda m: m.group(0).capitalize(), bajas))
    return " ".join(salida)


def es_sin_profesor(nombre: str) -> bool:
    return sin_acentos(nombre).upper().strip() in _SIN_PROFESOR


def a_entero(valor):
    if valor is None or isinstance(valor, bool):
        return None
    try:
        n = float(str(valor).strip().replace(",", ""))
    except ValueError:
        return None
    if n != n or n in (float("inf"), float("-inf")):
        return None
    return int(n)


def normalizar_dia(valor):
    t = sin_acentos(limpiar_texto(valor, 20)).upper()
    if not t:
        return None
    if t[:3] in ORDEN_DIAS:  # LUNES, MARTES, MIERCOLES...
        return t[:3]
    return _LETRA_DIA.get(t) if len(t) == 1 else None


def normalizar_hora(valor):
    """'0700' | '07:00' | '700' | 700 -> '07:00' (24 h). None si no se puede."""
    if valor is None or isinstance(valor, bool):
        return None
    m = re.fullmatch(r"(\d{1,2}):?(\d{2})(?::?\d{2})?", str(valor).strip())
    if not m:
        return None
    h, mi = int(m.group(1)), int(m.group(2))
    return f"{h:02d}:{mi:02d}" if h <= 23 and mi <= 59 else None


def normalizar_fecha(valor):
    """Devuelve 'AAAA-MM-DD' o None. Acepta ISO, dd/mm/aaaa y epoch (s o ms)."""
    if valor is None or valor == "" or isinstance(valor, bool):
        return None
    try:
        if isinstance(valor, (int, float)):
            ts = valor / 1000 if valor > 1e11 else valor
            return datetime.fromtimestamp(ts, MX_TZ).date().isoformat()
        t = str(valor).strip()
        m = re.match(r"(\d{4})-(\d{2})-(\d{2})", t)
        if m:
            return date(int(m.group(1)), int(m.group(2)), int(m.group(3))).isoformat()
        m = re.match(r"(\d{1,2})/(\d{1,2})/(\d{4})", t)
        if m:
            return date(int(m.group(3)), int(m.group(2)), int(m.group(1))).isoformat()
    except (ValueError, OverflowError, OSError):
        return None
    return None


# --------------------------------------------------------------------------- normalizador
def _buscar_campo(fila: dict, patron: str):
    """Primer (clave, valor) de la fila cuya clave coincide con el patron (tolerante a nombres)."""
    for k, v in fila.items():
        if re.match(patron, str(k).lower()):
            return k, v
    return None, None


def _sesiones(horarios, avisos: list[str], nrc: str) -> list[dict]:
    grupos: dict[tuple, dict] = {}
    for h in horarios if isinstance(horarios, list) else []:
        if not isinstance(h, dict):
            continue
        f_ini, f_fin = normalizar_fecha(h.get("fechinicio")), normalizar_fecha(h.get("fechfin"))
        for hr in h.get("horas") if isinstance(h.get("horas"), list) else []:
            if not isinstance(hr, dict):
                continue
            dia = normalizar_dia(hr.get("dia"))
            ini, fin = normalizar_hora(hr.get("horainicio")), normalizar_hora(hr.get("horafin"))
            if not (dia and ini and fin):
                avisos.append(f"NRC {nrc}: bloque de horario ilegible omitido ({hr.get('dia')!r} {hr.get('horainicio')!r}-{hr.get('horafin')!r})")
                continue
            edificio = limpiar_texto(hr.get("descedificio"), 80)
            aula = limpiar_texto(hr.get("aula"), 40)
            g = grupos.setdefault(
                (ini, fin, edificio, aula, f_ini, f_fin),
                {"dias": [], "hora_inicio": ini, "hora_fin": fin, "edificio": edificio,
                 "aula": aula, "fecha_inicio": f_ini, "fecha_fin": f_fin},
            )
            if dia not in g["dias"]:
                g["dias"].append(dia)
    sesiones = list(grupos.values())
    for s in sesiones:
        s["dias"].sort(key=ORDEN_DIAS.index)
    sesiones.sort(key=lambda s: (ORDEN_DIAS.index(s["dias"][0]), s["hora_inicio"]))
    return sesiones


def normalizar_respuesta(filas: list, ciclo: str, centro: dict, carrera: dict):
    """Convierte las filas crudas de 'horas-nrc' en secciones limpias.

    Devuelve (secciones, avisos, campos_no_usados).
    """
    secciones: list[dict] = []
    avisos: list[str] = []
    no_usados: set[str] = set()
    por_nrc: dict[str, dict] = {}
    ctx_carrera = carrera.get("id") if carrera.get("id") != "TODAS" else None  # 'TODAS' no es una carrera real
    for fila in filas:
        if not isinstance(fila, dict):
            avisos.append("Se omitio una fila que no es un objeto JSON.")
            continue
        nrc = limpiar_texto(fila.get("crn"), 20)
        if not nrc:
            avisos.append("Se omitio una fila sin NRC.")
            continue

        usados = set(_CAMPOS_USADOS)
        k_secc, v_secc = _buscar_campo(fila, r"^(id)?secc")
        k_cred, v_cred = _buscar_campo(fila, r"^(id)?cred")
        usados.update(k for k in (k_secc, k_cred) if k)
        no_usados.update(str(k) for k in fila if k not in usados)

        # La misma seccion (NRC) puede venir una vez por cada carrera a la que pertenece: se unen.
        carr = {"id": limpiar_texto(fila.get("idprograma"), 20) or ctx_carrera,
                "nombre": limpiar_texto(fila.get("descarrera"), 120) or None}
        if nrc in por_nrc:
            previas = por_nrc[nrc]["carreras"]
            igual = next((c for c in previas if c["id"] == carr["id"]), None)
            if igual is None and carr["id"]:
                previas.append(carr)
            elif igual is not None and igual["nombre"] is None:
                igual["nombre"] = carr["nombre"]
            continue

        cupo, disp = a_entero(fila.get("cupos")), a_entero(fila.get("cupodisponibl"))
        ocupados = cupo - disp if cupo is not None and disp is not None else None
        if ocupados is not None and ocupados < 0:
            avisos.append(f"NRC {nrc}: disponibles ({disp}) mayor que cupo ({cupo}).")
            ocupados = 0

        profes: list[str] = []
        lista = fila.get("profesores")
        for p in lista if isinstance(lista, list) else []:
            nombre = nombre_propio(p.get("nombprofesor") if isinstance(p, dict) else p)
            if nombre and not es_sin_profesor(nombre) and nombre not in profes:
                profes.append(nombre)

        por_nrc[nrc] = {
            "nrc": nrc,
            "clave": limpiar_texto(fila.get("idmateria"), 20),
            "materia": limpiar_texto(fila.get("descmateria"), 160),
            "seccion": limpiar_texto(v_secc, 10) or None,
            "carreras": [carr] if carr["id"] else [],
            "creditos": a_entero(v_cred),
            "cupo": cupo,
            "disponibles": disp,
            "ocupados": ocupados,
            "profesores": profes,
            "sesiones": _sesiones(fila.get("horarios"), avisos, nrc),
        }
    secciones = list(por_nrc.values())
    for sec in secciones:
        sec["carreras"].sort(key=lambda c: c["id"])
    secciones.sort(key=lambda s: (s["clave"], s["seccion"] or "", s["nrc"]))
    return secciones, avisos, sorted(no_usados)


# --------------------------------------------------------------------------- salida
CSV_COLUMNAS = [
    "ciclo", "centro", "carreras", "nrc", "clave", "materia", "seccion", "creditos",
    "cupo", "disponibles", "ocupados", "dias", "hora_inicio", "hora_fin", "edificio",
    "aula", "fecha_inicio", "fecha_fin", "profesores",
]


def _csv_seguro(valor):
    """Evita 'inyeccion de formulas' al abrir el CSV en Excel/Calc: el dato nunca se ejecuta."""
    if isinstance(valor, str) and valor[:1] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + valor
    return valor


def escribir_csv(ruta: Path, doc: dict) -> None:
    meta = doc["meta"]
    with open(ruta, "w", newline="", encoding="utf-8-sig") as f:  # utf-8-sig: Excel lee bien los acentos
        w = csv.writer(f)
        w.writerow(CSV_COLUMNAS)
        for s in doc["secciones"]:
            comunes = [
                meta["ciclo"], meta["centro"]["siglas"] or meta["centro"]["id"], "; ".join(c["id"] for c in s["carreras"]), s["nrc"],
                s["clave"], s["materia"], s["seccion"], s["creditos"], s["cupo"], s["disponibles"], s["ocupados"],
            ]
            profes = "; ".join(s["profesores"])
            filas = s["sesiones"] or [None]  # una fila por bloque horario (o una vacia si no hay horario)
            for ses in filas:
                horario = (
                    [" ".join(ses["dias"]), ses["hora_inicio"], ses["hora_fin"], ses["edificio"], ses["aula"],
                     ses["fecha_inicio"], ses["fecha_fin"]]
                    if ses else [""] * 7
                )
                w.writerow([_csv_seguro(c) if c is not None else "" for c in comunes + horario + [profes]])


def nombre_base(ciclo: str, carrera_id: str | None) -> str:
    """horarios_<ciclo> para todas las carreras; horarios_<ciclo>_<carrera> si es una sola (no se pisan)."""
    c = re.sub(r"[^A-Za-z0-9_-]", "", carrera_id or "")
    return f"horarios_{ciclo}" if c in ("", "TODAS") else f"horarios_{ciclo}_{c}"


def actualizar_indice_web(carpeta: Path) -> Path:
    """Escribe <carpeta>/index.json con los ciclos disponibles para el selector de la web."""
    items = []
    for p in sorted(carpeta.glob("horarios_*.json")):
        try:
            meta = json.loads(p.read_text(encoding="utf-8")).get("meta", {})
        except (ValueError, OSError):
            continue
        items.append({"archivo": p.name, "ciclo": meta.get("ciclo"), "carrera": meta.get("carrera"), "centro": meta.get("centro"),
                      "generado": meta.get("generado") or "", "sintetico": bool(meta.get("sintetico")),
                      "total_secciones": meta.get("total_secciones")})
    items.sort(key=lambda i: i["generado"], reverse=True)
    items.sort(key=lambda i: i["sintetico"])  # estable: primero los reales, mas recientes antes
    destino = carpeta / "index.json"
    escribir_json(destino, {"version": 1, "datasets": items})
    return destino


def escribir_json(ruta: Path, doc: dict) -> None:
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, indent=2)
        f.write("\n")


# --------------------------------------------------------------------------- cliente HTTP
class ClienteLeo:
    """Cliente minimo de la API web de LEO. Usa SOLO la cookie de sesion que el usuario aporta."""

    def __init__(self, cookie: str, base: str = API_BASE_DEFAULT, pausa: float = 1.5):
        import requests
        from http.cookiejar import DefaultCookiePolicy

        self._requests = requests
        self.base = base.rstrip("/")
        self.pausa = max(pausa, PAUSA_MINIMA)
        self._ultimo = 0.0
        self._csrf: str | None = None
        self.s = requests.Session()
        # La cookie viaja tal cual la copiaste del navegador. Se bloquea el cookie jar para que
        # ninguna Set-Cookie del servidor la pise o la reemplace.
        self.s.cookies.set_policy(DefaultCookiePolicy(allowed_domains=[]))
        self.s.headers.update({"User-Agent": USER_AGENT, "Accept": "application/json", "Cookie": cookie})

    def _url(self, servicio: str | None, ruta: str) -> str:
        partes = [self.base] + ([SERVICIOS[servicio]] if servicio else []) + [ruta.strip("/")]
        return "/".join(partes)

    def _pedir(self, metodo: str, url: str, **kw):
        espera = self.pausa - (time.monotonic() - self._ultimo)
        if self._ultimo and espera > 0:
            time.sleep(espera)
        print(f"  {metodo} {url.replace(self.base, '')}", file=sys.stderr)
        try:
            r = self.s.request(metodo, url, **kw)
        except self._requests.RequestException as e:
            raise ErrorLeo(f"No se pudo conectar con LEO: {type(e).__name__}. Revisa tu conexion e intenta de nuevo.") from None
        finally:
            self._ultimo = time.monotonic()
        if r.status_code == 401:
            raise ErrorSesion(
                "LEO respondio 401 (sesion no autenticada o vencida).\n"
                "  -> Inicia sesion de nuevo en https://leoalumnos.udg.mx, copia otra vez tu cookie y exporta LEO_COOKIE.\n"
                "  Las sesiones caducan en poco tiempo; el extractor no intenta iniciar sesion por ti."
            )
        if r.status_code == 403:
            raise ErrorSesion(
                "LEO respondio 403 (prohibido). El servidor rechazo esta peticion fuera del navegador.\n"
                "  -> No se intenta evadir esa proteccion. Usa el modo de respaldo:\n"
                "     en tu navegador (ya con sesion) abre Oferta Academica, busca tu carrera, y en DevTools > Network\n"
                "     copia la respuesta de 'horas-nrc' a un archivo; luego:  python horaria.py --input archivo.json --ciclo ... --carrera ..."
            )
        if r.status_code == 429:
            raise ErrorLeo(
                f"LEO respondio 429 (demasiadas peticiones; Retry-After={r.headers.get('Retry-After', '?')}). "
                "Me detengo: espera unos minutos y vuelve a correr con --pausa mayor."
            )
        if r.status_code >= 400:
            raise ErrorLeo(f"LEO respondio HTTP {r.status_code}: {limpiar_texto(r.text, 200)!r}")
        try:
            return r.json()
        except ValueError:
            raise ErrorLeo("La respuesta de LEO no es JSON (quiza cambio el sitio o te redirigio a un login).") from None

    @staticmethod
    def _filas(j, esperado: tuple[int, ...] = (200, 201)) -> list:
        if isinstance(j, list):
            return j
        if not isinstance(j, dict):
            raise ErrorLeo("Formato de respuesta inesperado (no es objeto ni lista).")
        cod = j.get("codigo")
        if cod is not None and a_entero(cod) not in esperado:
            raise ErrorLeo(f"LEO devolvio codigo={cod!r}, mensaje={limpiar_texto(j.get('mensaje') or j.get('message'), 200)!r}")
        r = j.get("respuesta")
        if r is None and "respuesta" in j:  # LEO a veces responde null cuando no hay resultados
            return []
        if not isinstance(r, list):
            raise ErrorLeo(f"Respuesta sin lista 'respuesta'. Claves recibidas: {sorted(j)[:12]}. Puede haber cambiado la API.")
        return r

    def csrf(self) -> str:
        if self._csrf is None:
            j = self._pedir("GET", self._url(None, "code"), timeout=TIMEOUT_DEFECTO)
            code = j.get("code") if isinstance(j, dict) else None
            if not code or not isinstance(code, str):
                raise ErrorLeo("No se obtuvo el token CSRF de /code (formato inesperado).")
            self._csrf = code
        return self._csrf

    def centros(self) -> list:
        return self._filas(self._pedir("GET", self._url("programas", "centros"), timeout=TIMEOUT_DEFECTO))

    def programas(self, id_centro: str) -> list:
        return self._filas(self._pedir("GET", self._url("programas", f"{id_centro}/programas-centros"), timeout=TIMEOUT_DEFECTO))

    def ciclos(self, id_programa: str) -> list:
        return self._filas(self._pedir("GET", self._url("programas", f"{id_programa}/ciclos"), timeout=TIMEOUT_DEFECTO))

    def catalogo(self, id_programa: str) -> list:
        return self._filas(self._pedir("GET", self._url("materias", f"{id_programa}/catalogos"), timeout=TIMEOUT_DEFECTO))

    def oferta(self, cuerpo: dict):
        """POST horas-nrc. Devuelve la respuesta completa (la app web espera HTTP 201 / codigo 201)."""
        headers = {"Content-Type": "application/json;charset=utf-8", "X-CSRF-TOKEN": self.csrf()}
        return self._pedir("POST", self._url("ofertas", "horas-nrc"), data=json.dumps(cuerpo), headers=headers, timeout=TIMEOUT_OFERTA)


# --------------------------------------------------------------------------- resolucion de ids
def _fmt_opciones(items, k_id: str, k_desc: str, tope: int = 40) -> str:
    filas = [f"    {limpiar_texto(i.get(k_id), 30):<12} {limpiar_texto(i.get(k_desc), 70)}" for i in items if isinstance(i, dict)]
    extra = f"\n    ... y {len(filas) - tope} mas" if len(filas) > tope else ""
    return "\n".join(filas[:tope]) + extra


def resolver_centro(items: list, pedido: str) -> dict:
    canon = lambda t: re.sub(r"[^A-Z0-9]", "", sin_acentos(str(t or "")).upper())  # noqa: E731
    p = canon(pedido)
    for i in items:
        if isinstance(i, dict) and p in (canon(i.get("siglas")), canon(i.get("idcentro"))):
            return i
    raise ErrorUso(f"No encontre el centro {pedido!r}. Opciones (clave / siglas):\n" +
                   "\n".join(f"    {limpiar_texto(i.get('idcentro'), 8):<6} {limpiar_texto(i.get('siglas'), 12):<10} {limpiar_texto(i.get('descripcion'), 60)}"
                             for i in items if isinstance(i, dict)))


def resolver_carrera(items: list, pedido: str) -> dict:
    canon = lambda t: re.sub(r"[^A-Z0-9]", "", sin_acentos(str(t or "")).upper())  # noqa: E731
    p = canon(pedido)
    if p == "TODAS":
        return {"programa": "TODAS", "descprograma": "TODAS LAS CARRERAS"}
    for i in items:
        if isinstance(i, dict) and canon(i.get("programa")) == p:
            return i
    raise ErrorUso(f"No encontre la carrera {pedido!r} en ese centro. Opciones:\n" + _fmt_opciones(items, "programa", "descprograma") +
                   "\n  (ICOM puede haber cambiado de clave con un plan nuevo; usa la que aparezca arriba.)")


def clave_ciclo(texto) -> str:
    """Forma comparable de un ciclo: '2027-A', '2027 a' y '2027A' son lo mismo; '202710' = '2027A', '202720' = '2027B'.

    LEO escribe los ciclos con guion ('2027-A') y tiene otros tipos ('2025-C', '2026-E'...)."""
    x = re.sub(r"[^A-Z0-9]", "", sin_acentos(str(texto or "")).upper())
    m = re.fullmatch(r"(\d{4})(10|20)", x)
    return m.group(1) + ("A" if m.group(2) == "10" else "B") if m else x


def resolver_ciclo(items: list, pedido: str) -> str:
    """Devuelve el ciclo TAL COMO lo escribe LEO (es lo que espera la peticion de oferta)."""
    reales = {clave_ciclo(i.get("ciclo")): str(i.get("ciclo")).strip() for i in items if isinstance(i, dict) and i.get("ciclo")}
    if clave_ciclo(pedido) in reales:
        return reales[clave_ciclo(pedido)]
    raise ErrorUso(f"No encontre el ciclo {pedido!r}. Ciclos disponibles: {', '.join(sorted(reales.values())) or '(ninguno)'}")


def mapa_creditos(catalogo: list) -> dict[str, int]:
    """Mejor esfuerzo: lee creditos del catalogo de materias si la forma del JSON lo permite."""
    out: dict[str, int] = {}
    for fila in catalogo:
        if not isinstance(fila, dict):
            continue
        clave = None
        for patron in (r"^idmateria$", r"^clave$", r"^cve", r"^materia$"):  # 'materia' puede ser el NOMBRE: va al final
            _, clave = _buscar_campo(fila, patron)
            if clave:
                break
        _, cred = _buscar_campo(fila, r"^(id)?cred")
        c = a_entero(cred)
        if clave and c is not None:
            out[limpiar_texto(clave, 20).upper()] = c
    return out


# --------------------------------------------------------------------------- CLI
def leer_cookie() -> str:
    cookie = os.environ.get("LEO_COOKIE", "").strip()
    if not cookie:
        raise ErrorUso(
            "Falta la variable de entorno LEO_COOKIE (tu propia sesion).\n"
            "  1) Inicia sesion tu mismo en https://leoalumnos.udg.mx\n"
            "  2) DevTools (F12) > Network > cualquier peticion a leo.udg.mx (ej. horas-nrc) > Request Headers > copia el valor de 'Cookie'\n"
            "     (la pestana Application > Cookies suele no mostrar leo.udg.mx)\n"
            "  3) read -rs LEO_COOKIE && export LEO_COOKIE    (pega el valor; asi no queda en el historial del shell)\n"
            "  Alternativa sin cookie: --input respuesta.json (ver README)."
        )
    if re.search(r"[\r\n]", cookie):
        raise ErrorUso("LEO_COOKIE no puede contener saltos de linea.")
    if "=" not in cookie:  # solo el valor pegado
        cookie = f"LEO_WEB_SESSION={cookie}"
    return cookie


def cargar_respuesta_local(ruta: str):
    p = Path(ruta)
    if not p.is_file():
        raise ErrorUso(f"No existe el archivo {ruta!r}.")
    if p.stat().st_size > 50 * 1024 * 1024:
        raise ErrorUso("El archivo es demasiado grande (>50 MB).")
    try:
        crudo = json.loads(p.read_text(encoding="utf-8"))
    except (ValueError, UnicodeDecodeError) as e:
        raise ErrorUso(f"{ruta!r} no es un JSON valido: {e}") from None
    return crudo


def listar(cliente: ClienteLeo, que: str, args) -> None:
    if que == "centros":
        print("Centros (clave / siglas / nombre):")
        print("\n".join(f"  {limpiar_texto(i.get('idcentro'), 8):<6} {limpiar_texto(i.get('siglas'), 12):<10} {limpiar_texto(i.get('descripcion'), 70)}"
                        for i in cliente.centros() if isinstance(i, dict)))
        return
    centro = resolver_centro(cliente.centros(), args.centro)
    id_centro = str(centro["idcentro"])
    carreras = cliente.programas(id_centro)
    if que == "carreras":
        print(f"Carreras de {centro.get('siglas') or id_centro}:\n" + _fmt_opciones(carreras, "programa", "descprograma", tope=500))
        return
    carrera = resolver_carrera(carreras, args.carrera)
    ciclos = cliente.ciclos(str(carrera["programa"]))
    print(f"Ciclos disponibles para {carrera['programa']}: " + ", ".join(sorted(str(c.get("ciclo")) for c in ciclos if isinstance(c, dict))))


def oferta_por_carrera(cliente: "ClienteLeo", programas: list, ciclo: str, id_centro: str, avisos: list[str]) -> list:
    """Pide la oferta de cada carrera del centro (con la pausa del cliente) y junta las filas.

    Las secciones repetidas se reducen a {crn, idprograma, descarrera}: el normalizador las une."""
    ids = [str(p.get("programa")) for p in programas if isinstance(p, dict) and p.get("programa")]
    print(f"Pidiendo la oferta carrera por carrera: {len(ids)} carreras (~{len(ids) * cliente.pausa / 60:.0f} min)...", file=sys.stderr)
    vistos: set = set()
    filas: list = []
    for n, id_prog in enumerate(ids, 1):
        try:
            lista = ClienteLeo._filas(cliente.oferta({"idciclo": ciclo, "idcentro": id_centro, "idprograma": id_prog}), esperado=(201, 200))
        except ErrorSesion:
            raise
        except ErrorLeo as e:  # una carrera rara no detiene todo
            avisos.append(f"Carrera {id_prog}: {str(e).splitlines()[0][:150]}")
            continue
        for f in lista:
            if not isinstance(f, dict):
                continue
            if f.get("crn") in vistos:
                filas.append({"crn": f.get("crn"), "idprograma": f.get("idprograma"), "descarrera": f.get("descarrera")})
            else:
                vistos.add(f.get("crn"))
                filas.append(f)
        if n % 20 == 0:
            print(f"  {n}/{len(ids)} carreras, {len(vistos)} secciones", file=sys.stderr)
    return filas


def construir_documento(secciones, avisos, no_usados, ciclo, centro, carrera, sintetico) -> dict:
    return {
        "meta": {
            "version_esquema": 2,
            "ciclo": ciclo,
            "centro": centro,
            "carrera": carrera,
            "generado": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "fuente": "LEO UdeG - Oferta academica (leoalumnos.udg.mx/oferta-academica)",
            "extractor": f"horaria.py {VERSION}",
            "total_secciones": len(secciones),
            "sintetico": bool(sintetico),
            "campos_no_usados": no_usados,
            "avisos": avisos[:200],
        },
        "secciones": secciones,
    }


def ejecutar(args) -> int:
    if not args.listar and not args.ciclo:
        raise ErrorUso("Falta --ciclo (ej. --ciclo 2026B).")
    if args.pausa < PAUSA_MINIMA:
        raise ErrorUso(f"--pausa debe ser >= {PAUSA_MINIMA} s (ritmo amable con el servidor).")
    if args.ciclo and not re.fullmatch(r"[A-Za-z0-9_-]{1,20}", args.ciclo):
        raise ErrorUso("--ciclo solo admite letras, numeros, '-' y '_'.")

    sintetico = False
    raw_a_guardar = None
    centro_info = {"id": None, "siglas": args.centro.upper(), "nombre": None}
    carrera_info = {"id": args.carrera.upper(), "nombre": None}
    ciclo_final = args.ciclo.upper() if args.ciclo else None
    mapa_cred: dict[str, int] = {}
    avisos_previos: list[str] = []

    if args.input:
        if args.listar:
            raise ErrorUso("--listar necesita conexion; no se combina con --input.")
        crudo = cargar_respuesta_local(args.input)
        sintetico = isinstance(crudo, dict) and crudo.get("_sintetico") is True
        filas = ClienteLeo._filas(crudo)
        print(f"Modo sin red: {len(filas)} filas leidas de {args.input}", file=sys.stderr)
        raw_a_guardar = None  # ya existe en disco
    else:
        cliente = ClienteLeo(leer_cookie(), args.api_base, args.pausa)
        if args.listar:
            listar(cliente, args.listar, args)
            return 0
        print("Resolviendo centro, carrera y ciclo...", file=sys.stderr)
        centro = resolver_centro(cliente.centros(), args.centro)
        id_centro = str(centro["idcentro"])
        programas = cliente.programas(id_centro)
        carrera = resolver_carrera(programas, args.carrera)
        id_programa = str(carrera["programa"])
        ciclo_final = resolver_ciclo(cliente.ciclos(id_programa), args.ciclo)
        centro_info = {"id": id_centro, "siglas": limpiar_texto(centro.get("siglas"), 20) or None,
                       "nombre": limpiar_texto(centro.get("descripcion"), 120) or None}
        carrera_info = {"id": id_programa, "nombre": limpiar_texto(carrera.get("descprograma"), 120) or None}
        cuerpo = {"idciclo": ciclo_final, "idcentro": id_centro, "idprograma": id_programa}
        if args.materia:
            cuerpo["idmateria"] = args.materia.upper()
        if id_programa == "TODAS" and not args.materia:
            # LEO no acepta 'TODAS' sin clave de materia (responde 400): se pide carrera por carrera y se une.
            filas = oferta_por_carrera(cliente, programas, ciclo_final, id_centro, avisos_previos)
            raw_a_guardar = {"codigo": 201, "respuesta": filas, "_nota": "una peticion por carrera"}
        else:
            print(f"Pidiendo la oferta de {id_programa} en {centro_info['siglas'] or id_centro}, ciclo {ciclo_final}...", file=sys.stderr)
            crudo = cliente.oferta(cuerpo)
            filas = ClienteLeo._filas(crudo, esperado=(201, 200))
            raw_a_guardar = crudo
        if not args.sin_catalogo and id_programa != "TODAS" and filas and not any(_buscar_campo(f, r"^(id)?cred")[0] for f in filas if isinstance(f, dict)):
            print("La oferta no trae creditos; intento leerlos del catalogo de materias (mejor esfuerzo)...", file=sys.stderr)
            try:
                mapa_cred = mapa_creditos(cliente.catalogo(id_programa))
            except ErrorSesion:
                raise
            except ErrorLeo as e:
                print(f"  (catalogo no disponible: {str(e).splitlines()[0]})", file=sys.stderr)

    secciones, avisos, no_usados = normalizar_respuesta(filas, ciclo_final, centro_info, carrera_info)
    avisos = avisos_previos + avisos
    if mapa_cred:
        for s in secciones:
            if s["creditos"] is None:
                s["creditos"] = mapa_cred.get(s["clave"].upper())
        if not any(s["creditos"] is not None for s in secciones):
            avisos.append("El catalogo no pudo asociarse a las claves de la oferta; creditos quedan en null.")
    if not secciones:
        avisos.append("La oferta llego vacia: revisa ciclo/carrera o que ya este publicada.")

    doc = construir_documento(secciones, avisos, no_usados, ciclo_final, centro_info, carrera_info, sintetico)
    salida = Path(args.salida)
    salida.mkdir(parents=True, exist_ok=True)
    base = nombre_base(args.ciclo.upper(), carrera_info["id"])
    escribir_json(salida / f"{base}.json", doc)
    escribir_csv(salida / f"{base}.csv", doc)
    escritos = [salida / f"{base}.json", salida / f"{base}.csv"]
    if raw_a_guardar is not None and not args.sin_raw:
        escribir_json(salida / f"raw_{base[len('horarios_'):]}.json", raw_a_guardar)
        escritos.append(salida / f"raw_{base[len('horarios_'):]}.json")
    if not args.sin_web:
        web_dir = Path(args.web_dir)
        if web_dir.is_dir():
            shutil.copyfile(salida / f"{base}.json", web_dir / f"{base}.json")
            escritos += [web_dir / f"{base}.json", actualizar_indice_web(web_dir)]

    materias = {s["clave"] for s in secciones}
    sin_horario = sum(1 for s in secciones if not s["sesiones"])
    print(f"\nListo: {len(secciones)} secciones de {len(materias)} materias ({sin_horario} sin horario publicado).")
    if sintetico:
        print("AVISO: el archivo de entrada esta marcado como DATOS SINTETICOS DE EJEMPLO, no son datos reales.")
    for a in avisos[:10]:
        print(f"  ! {a}")
    if len(avisos) > 10:
        print(f"  ! ... y {len(avisos) - 10} avisos mas (ver meta.avisos en el JSON)")
    if no_usados:
        print(f"  i Campos de la API que no uso: {', '.join(no_usados)}  (si alguno es 'seccion'/'creditos' con otro nombre, avisame)")
    print("Archivos:\n" + "\n".join(f"  {p}" for p in escritos))
    return 0


def construir_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="horaria.py",
        description="Descarga y normaliza la oferta academica de LEO (UdeG) usando TU propia sesion.",
        epilog="Variable de entorno: LEO_COOKIE (tu cookie de sesion; ver README).",
    )
    p.add_argument("--ciclo", help="Ciclo, ej. 2026B (tambien acepta 202620).")
    p.add_argument("--carrera", default="TODAS", help="Clave de carrera, ej. ICOM. Por defecto TODAS: todas las del centro, para ver a que carrera pertenece cada materia.")
    p.add_argument("--centro", default="CUCEI", help="Siglas o clave del centro (default CUCEI).")
    p.add_argument("--materia", help="Opcional: limitar a una clave de materia.")
    p.add_argument("--input", metavar="ARCHIVO.json", help="Modo sin red: procesa una respuesta 'horas-nrc' guardada del navegador.")
    p.add_argument("--listar", choices=["centros", "carreras", "ciclos"], help="Muestra opciones validas y termina.")
    p.add_argument("--salida", default="data", help="Carpeta de salida (default data).")
    p.add_argument("--web-dir", default="web/data", help="Carpeta de datos de la web (default web/data).")
    p.add_argument("--pausa", type=float, default=1.5, help=f"Segundos entre peticiones (min {PAUSA_MINIMA}, default 1.5).")
    p.add_argument("--sin-web", action="store_true", help="No copiar el JSON ni actualizar web/data/index.json.")
    p.add_argument("--sin-raw", action="store_true", help="No guardar la respuesta cruda (data/raw_<ciclo>.json).")
    p.add_argument("--sin-catalogo", action="store_true", help="No consultar el catalogo para buscar creditos.")
    p.add_argument("--api-base", default=os.environ.get("LEO_API_BASE", API_BASE_DEFAULT), help=argparse.SUPPRESS)
    return p


def main(argv=None) -> int:
    args = construir_parser().parse_args(argv)
    try:
        return ejecutar(args)
    except ErrorLeo as e:
        print(f"\nError: {e}", file=sys.stderr)
        return e.codigo_salida
    except KeyboardInterrupt:
        print("\nInterrumpido.", file=sys.stderr)
        return 130


if __name__ == "__main__":
    sys.exit(main())
