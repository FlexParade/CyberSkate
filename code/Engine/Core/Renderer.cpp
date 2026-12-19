#include "Renderer.h"
#include <algorithm>
#include <cstring>
#include <string>
#include <vector>
#include <cstdlib>
#ifdef _WIN32
#include <windows.h>
#endif
namespace CyberSkate
{
#if defined(CYBERSKATE_HEADLESS)
static long g_headlessFramesPumped = 0;
static long g_headlessFramesDrawn = 0;
#endif
#if !defined(_WIN32) && !defined(CYBERSKATE_HEADLESS)
struct Display;
using WindowHandle = unsigned long;
using Atom = unsigned long;
using GC = struct _XGC*;
using KeySym = unsigned long;

struct XPoint
{
    short x;
    short y;
};

struct XKeyEvent
{
    int type;
    unsigned long serial;
    int send_event;
    Display* display;
    WindowHandle window;
    WindowHandle root;
    WindowHandle subwindow;
    unsigned long time;
    int x;
    int y;
    int x_root;
    int y_root;
    unsigned int state;
    unsigned int keycode;
    int same_screen;
};

struct XClientMessageEvent
{
    int type;
    unsigned long serial;
    int send_event;
    Display* display;
    WindowHandle window;
    Atom message_type;
    int format;

    union
    {
        char b[20];
        short s[10];
        long l[5];
    } data;
};

union XEvent
{
    int type;
    XKeyEvent xkey;
    XClientMessageEvent xclient;
    long pad[24];
};

extern "C"
{
    Display* XOpenDisplay(const char*);
    int XCloseDisplay(Display*);
    int XDefaultScreen(Display*);
    WindowHandle XRootWindow(Display*, int);
    WindowHandle XCreateSimpleWindow(Display*, WindowHandle, int, int, unsigned int, unsigned int,
                                     unsigned int, unsigned long, unsigned long);
    int XStoreName(Display*, WindowHandle, const char*);
    int XSelectInput(Display*, WindowHandle, long);
    int XMapWindow(Display*, WindowHandle);
    int XDestroyWindow(Display*, WindowHandle);
    GC XCreateGC(Display*, WindowHandle, unsigned long, void*);
    int XFreeGC(Display*, GC);
    int XSetForeground(Display*, GC, unsigned long);
    int XFillRectangle(Display*, WindowHandle, GC, int, int, unsigned int, unsigned int);
    int XDrawLine(Display*, WindowHandle, GC, int, int, int, int);
    int XFillPolygon(Display*, WindowHandle, GC, XPoint*, int, int, int);
    int XDrawString(Display*, WindowHandle, GC, int, int, const char*, int);
    int XFlush(Display*);
    int XPending(Display*);
    int XNextEvent(Display*, XEvent*);
    int XPeekEvent(Display*, XEvent*);
    Atom XInternAtom(Display*, const char*, int);
    int XSetWMProtocols(Display*, WindowHandle, Atom*, int);
    KeySym XLookupKeysym(XKeyEvent*, int);
}
const long PressMask = 1L << 0;
const long ReleaseMask = 1L << 1;
const long StructureMask = 1L << 17;
const int EventKeyPress = 2;
const int EventKeyRelease = 3;
const int EventClient = 33;
const unsigned long KeySpace = 0x0020;
const unsigned long KeyA = 0x0061;
const unsigned long KeyD = 0x0064;
const unsigned long KeyF = 0x0066;
const unsigned long KeyY = 0x0079;
const unsigned long KeyQ = 0x0071;
const unsigned long KeyR = 0x0072;
const unsigned long KeyG = 0x0067;
const unsigned long KeyS = 0x0073;
const unsigned long KeyT = 0x0074;
const unsigned long KeyW = 0x0077;
const unsigned long KeyEscape = 0xff1b;
const unsigned long KeyLeft = 0xff51;
const unsigned long KeyUp = 0xff52;
const unsigned long KeyRight = 0xff53;
const unsigned long KeyDownArrow = 0xff54;
#endif
Renderer::Renderer()
{
    open = false;
    closeRequested = false;
    width = 960;
    height = 540;
    display = nullptr;
    window = 0;
    gc = nullptr;
    heldCount = 0;
}

Renderer::~Renderer()
{
    Close();
}

void Renderer::Initialize()
{
    Open(960, 540, "CyberSkate");
}

void Renderer::BeginFrame() {}

void Renderer::Draw() {}

void Renderer::EndFrame() {}

void Renderer::Remember(unsigned long key, bool down)
{
    if (down)
    {
        for (int i = 0; i < heldCount; i++)
        {
            if (held[i] == key)
                return;
        }
        if (heldCount < 16)
            held[heldCount++] = key;
        return;
    }
    int write = 0;
    for (int i = 0; i < heldCount; i++)
    {
        if (held[i] != key)
            held[write++] = held[i];
    }
    heldCount = write;
}
#if defined(CYBERSKATE_HEADLESS)
// ---------------------------------------------------------------------------
// Headless backend (CMake: -DCYBERSKATE_HEADLESS=ON, or auto when no X11).
// A virtual 960x540 surface that never receives keys. Interactive runs close
// after CYBERSKATE_HEADLESS_FRAMES frames (default 600, about 10 s).
// ---------------------------------------------------------------------------
bool Renderer::Open(int newWidth, int newHeight, const char* title)
{
    (void)title;
    width = newWidth;
    height = newHeight;
    closeRequested = false;
    heldCount = 0;
    g_headlessFramesPumped = 0;
    g_headlessFramesDrawn = 0;
    open = true;
    return true;
}

void Renderer::Close()
{
    open = false;
}

bool Renderer::IsDown(Key key) const
{
    (void)key;
    return false;
}

void Renderer::Pump()
{
    long limit = 600;
    if (const char* env = std::getenv("CYBERSKATE_HEADLESS_FRAMES"))
        limit = std::strtol(env, nullptr, 10);
    if (limit > 0 && ++g_headlessFramesPumped >= limit)
        closeRequested = true;
}
#elif defined(_WIN32)
static Renderer* windowRenderer = nullptr;

static LRESULT CALLBACK StreetProc(HWND hwnd, UINT message, WPARAM wparam, LPARAM lparam)
{
    if (message == WM_CLOSE)
    {
        if (windowRenderer)
            windowRenderer->Close();
        return 0;
    }
    return DefWindowProc(hwnd, message, wparam, lparam);
}

bool Renderer::Open(int newWidth, int newHeight, const char* title)
{
    width = newWidth;
    height = newHeight;
    closeRequested = false;
    windowRenderer = this;
    (void)title;
    WNDCLASSW windowClass = {};
    windowClass.lpfnWndProc = StreetProc;
    windowClass.hInstance = GetModuleHandle(nullptr);
    windowClass.lpszClassName = L"CyberSkateWindow";
    windowClass.hCursor = LoadCursor(nullptr, IDC_ARROW);
    RegisterClassW(&windowClass);
    HWND hwnd =
        CreateWindowW(L"CyberSkateWindow", L"CyberSkate", WS_OVERLAPPEDWINDOW, CW_USEDEFAULT, CW_USEDEFAULT,
                      width, height, nullptr, nullptr, GetModuleHandle(nullptr), nullptr);
    if (!hwnd)
        return false;
    window = (unsigned long)hwnd;
    ShowWindow(hwnd, SW_SHOW);
    UpdateWindow(hwnd);
    open = true;
    return true;
}

void Renderer::Close()
{
    if (window)
        DestroyWindow((HWND)window);
    window = 0;
    open = false;
    closeRequested = true;
    windowRenderer = nullptr;
}

bool Renderer::IsDown(Key key) const
{
    int code = 0;
    switch (key)
    {
    case Key::Forward:
        return (GetAsyncKeyState('W') & 0x8000) || (GetAsyncKeyState(VK_UP) & 0x8000);
    case Key::Back:
        return (GetAsyncKeyState('S') & 0x8000) || (GetAsyncKeyState(VK_DOWN) & 0x8000);
    case Key::Left:
        return (GetAsyncKeyState('A') & 0x8000) || (GetAsyncKeyState(VK_LEFT) & 0x8000);
    case Key::Right:
        return (GetAsyncKeyState('D') & 0x8000) || (GetAsyncKeyState(VK_RIGHT) & 0x8000);
    case Key::Jump:
        code = VK_SPACE;
        break;
    case Key::Trick:
        code = 'T';
        break;
    case Key::Grind:
        code = 'G';
        break;
    case Key::Spray:
        code = 'F';
        break;
    case Key::AutoTrick:
        code = 'Y';
        break;
    case Key::Stance:
        code = 'Q';
        break;
    case Key::Gear:
        code = 'R';
        break;
    case Key::Quit:
        code = VK_ESCAPE;
        break;
    }
    return (GetAsyncKeyState(code) & 0x8000) != 0;
}

void Renderer::Pump()
{
    MSG message;
    while (PeekMessage(&message, nullptr, 0, 0, PM_REMOVE))
    {
        if (message.message == WM_QUIT)
            closeRequested = true;
        TranslateMessage(&message);
        DispatchMessage(&message);
    }
}
#else
bool Renderer::Open(int newWidth, int newHeight, const char* title)
{
    width = newWidth;
    height = newHeight;
    closeRequested = false;
    heldCount = 0;
    Display* screen = XOpenDisplay(nullptr);
    if (!screen)
        return false;
    int index = XDefaultScreen(screen);
    WindowHandle created = XCreateSimpleWindow(screen, XRootWindow(screen, index), 40, 40, (unsigned)width,
                                               (unsigned)height, 0, 0, 0x14141c);
    XStoreName(screen, created, title);
    XSelectInput(screen, created, PressMask | ReleaseMask | StructureMask);
    Atom closeAtom = XInternAtom(screen, "WM_DELETE_WINDOW", 0);
    XSetWMProtocols(screen, created, &closeAtom, 1);
    GC context = XCreateGC(screen, created, 0, nullptr);
    XMapWindow(screen, created);
    XFlush(screen);
    display = screen;
    window = created;
    gc = context;
    open = true;
    return true;
}

void Renderer::Close()
{
    Display* screen = (Display*)display;
    if (screen)
    {
        if (gc)
            XFreeGC(screen, (GC)gc);
        if (window)
            XDestroyWindow(screen, window);
        XCloseDisplay(screen);
    }
    display = nullptr;
    window = 0;
    gc = nullptr;
    open = false;
}

bool Renderer::IsDown(Key key) const
{
    auto down = [&](unsigned long symbol)
    {
        for (int i = 0; i < heldCount; i++)
        {
            if (held[i] == symbol)
                return true;
        }
        return false;
    };
    switch (key)
    {
    case Key::Forward:
        return down(KeyW) || down(KeyUp);
    case Key::Back:
        return down(KeyS) || down(KeyDownArrow);
    case Key::Left:
        return down(KeyA) || down(KeyLeft);
    case Key::Right:
        return down(KeyD) || down(KeyRight);
    case Key::Jump:
        return down(KeySpace);
    case Key::Trick:
        return down(KeyT);
    case Key::Grind:
        return down(KeyG);
    case Key::Spray:
        return down(KeyF);
    case Key::AutoTrick:
        return down(KeyY);
    case Key::Stance:
        return down(KeyQ);
    case Key::Gear:
        return down(KeyR);
    case Key::Quit:
        return down(KeyEscape);
    }
    return false;
}

void Renderer::Pump()
{
    Display* screen = (Display*)display;
    if (!screen)
        return;
    Atom closeAtom = XInternAtom(screen, "WM_DELETE_WINDOW", 0);
    while (XPending(screen))
    {
        XEvent event;
        XNextEvent(screen, &event);
        if (event.type == EventKeyRelease && XPending(screen))
        {
            XEvent next;
            XPeekEvent(screen, &next);
            if (next.type == EventKeyPress && next.xkey.keycode == event.xkey.keycode &&
                next.xkey.time == event.xkey.time)
            {
                XNextEvent(screen, &next);
                continue;
            }
        }
        if (event.type == EventKeyPress || event.type == EventKeyRelease)
        {
            Remember((unsigned long)XLookupKeysym(&event.xkey, 0), event.type == EventKeyPress);
        }
        else if (event.type == EventClient && (Atom)event.xclient.data.l[0] == closeAtom)
        {
            closeRequested = true;
        }
    }
}
#endif
bool Renderer::IsOpen() const
{
    return open && !closeRequested;
}

bool Renderer::WantsClose() const
{
    return closeRequested;
}

// X11 core fonts / GDI TextOutA are 8-bit: transliterate the UTF-8 glyphs the HUD
// uses for meters so they do not render as mojibake (TD fix).
static std::string AsciiSafe(const std::string& in)
{
    std::string out;
    for (size_t i = 0; i < in.size();)
    {
        unsigned char c = (unsigned char)in[i];
        if (c < 0x80)
        {
            out += (char)c;
            i++;
            continue;
        }
        if (in.compare(i, 3, "\xE2\x96\x88") == 0)
            out += '#'; // full block
        else if (in.compare(i, 3, "\xE2\x96\x91") == 0 || in.compare(i, 3, "\xE2\x96\x92") == 0)
            out += '-'; // light/medium shade
        else if (in.compare(i, 3, "\xE2\x80\x94") == 0 || in.compare(i, 3, "\xE2\x80\x93") == 0)
            out += '-'; // dashes
        else
            out += '?';
        size_t len = (c >= 0xF0) ? 4 : (c >= 0xE0) ? 3 : (c >= 0xC0) ? 2 : 1;
        i += len;
    }
    return out;
}

static std::vector<std::string> Lines(const std::string& raw)
{
    const std::string text = AsciiSafe(raw);
    std::vector<std::string> lines;
    std::string line;
    for (char c : text)
    {
        if (c == '\n')
        {
            lines.push_back(line);
            line.clear();
        }
        else
        {
            line.push_back(c);
        }
    }
    lines.push_back(line);
    return lines;
}

void Renderer::DrawStreet(const DemoFrame& frame, const std::string& mission, const std::string& objective,
                          const std::string& hud)
{
    Pump();
    if (!IsOpen())
        return;

    struct Point
    {
        int x;
        int y;
        float scale;
        bool ok;
    };

    static float focusX = 0.0f;
    static float focusZ = 0.0f;
    static int ready = 0;
    if (!ready)
    {
        focusX = frame.x;
        focusZ = frame.z;
        ready = 1;
    }
    focusX += (frame.x - focusX) * 0.12f;
    focusZ += (frame.z - focusZ) * 0.18f;
    const float eye = 8.0f;
    const float horizon = height * 0.36f;
    const float nearGround = height * 0.88f;
    const float half = frame.halfWidth;
    auto project = [&](float x, float y, float z) -> Point
    {
        Point point;
        float ahead = (focusZ - z) + eye;
        point.ok = ahead > 1.8f && ahead < 90.0f;
        point.scale = eye / ahead;
        point.x = width / 2 + (int)((x - focusX) * (width * 0.44f / half) * point.scale);
        float ground = horizon + (nearGround - horizon) * point.scale;
        point.y = (int)(ground - y * 90.0f * point.scale);
        return point;
    };
#if defined(CYBERSKATE_HEADLESS)
    // Headless backend: geometry is projected and laid out exactly as on screen, but
    // nothing is rasterised. Keeps --check and CI runs identical to windowed runs.
    auto fill = [](auto&&...) {};
    auto stroke = [](auto&&...) {};
    auto quad = [](auto&&...) {};
    auto text = [](auto&&...) {};
#elif defined(_WIN32)
    HWND hwnd = (HWND)window;
    HDC dc = GetDC(hwnd);
    auto fill = [&](int x, int y, int w, int h, unsigned rgb)
    {
        if (w < 1 || h < 1)
            return;
        HBRUSH brush = CreateSolidBrush(RGB((rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255));
        RECT rect{x, y, x + w, y + h};
        FillRect(dc, &rect, brush);
        DeleteObject(brush);
    };
    auto stroke = [&](int x0, int y0, int x1, int y1, unsigned rgb)
    {
        HPEN pen = CreatePen(PS_SOLID, 2, RGB((rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255));
        HPEN old = (HPEN)SelectObject(dc, pen);
        MoveToEx(dc, x0, y0, nullptr);
        LineTo(dc, x1, y1);
        SelectObject(dc, old);
        DeleteObject(pen);
    };
    auto quad = [&](int x0, int y0, int x1, int y1, int x2, int y2, int x3, int y3, unsigned rgb)
    {
        POINT poly[4] = {{x0, y0}, {x1, y1}, {x2, y2}, {x3, y3}};
        HBRUSH brush = CreateSolidBrush(RGB((rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255));
        HBRUSH old = (HBRUSH)SelectObject(dc, brush);
        Polygon(dc, poly, 4);
        SelectObject(dc, old);
        DeleteObject(brush);
    };
    auto text = [&](int x, int y, const std::string& value)
    {
        SetBkMode(dc, TRANSPARENT);
        SetTextColor(dc, RGB(236, 236, 244));
        TextOutA(dc, x, y, value.c_str(), (int)value.size());
    };
#else
    Display* screen = (Display*)display;
    GC context = (GC)gc;
    auto fill = [&](int x, int y, int w, int h, unsigned rgb)
    {
        if (w < 1 || h < 1)
            return;
        XSetForeground(screen, context, rgb);
        XFillRectangle(screen, window, context, x, y, (unsigned)w, (unsigned)h);
    };
    auto stroke = [&](int x0, int y0, int x1, int y1, unsigned rgb)
    {
        XSetForeground(screen, context, rgb);
        XDrawLine(screen, window, context, x0, y0, x1, y1);
    };
    auto quad = [&](int x0, int y0, int x1, int y1, int x2, int y2, int x3, int y3, unsigned rgb)
    {
        XPoint poly[4];
        poly[0].x = (short)x0;
        poly[0].y = (short)y0;
        poly[1].x = (short)x1;
        poly[1].y = (short)y1;
        poly[2].x = (short)x2;
        poly[2].y = (short)y2;
        poly[3].x = (short)x3;
        poly[3].y = (short)y3;
        XSetForeground(screen, context, rgb);
        XFillPolygon(screen, window, context, poly, 4, 0, 0);
    };
    auto text = [&](int x, int y, const std::string& value)
    {
        XSetForeground(screen, context, 0xececf4);
        XDrawString(screen, window, context, x, y, value.c_str(), (int)value.size());
    };
#endif
    fill(0, 0, width, (int)horizon, 0x070612);
    fill(0, (int)horizon - 24, width, 48, 0x3a1848);
    fill(0, (int)horizon, width, height, 0x100e16);
    Point nearL = project(-half, 0.0f, focusZ - 1.0f);
    Point nearR = project(half, 0.0f, focusZ - 1.0f);
    Point farL = project(-half, 0.0f, focusZ - 76.0f);
    Point farR = project(half, 0.0f, focusZ - 76.0f);
    quad(nearL.x, nearL.y, nearR.x, nearR.y, farR.x, farR.y, farL.x, farL.y, 0x171a24);
    stroke(nearL.x, nearL.y, farL.x, farL.y, 0x35f0c8);
    stroke(nearR.x, nearR.y, farR.x, farR.y, 0xff4d8d);
    float spacing = 8.0f;
    float phase = focusZ - spacing * (int)(focusZ / spacing);
    if (phase < 0.0f)
        phase += spacing;
    for (int i = 0; i < 11; i++)
    {
        float z = focusZ - phase - i * spacing;
        Point a = project(-0.16f, 0.02f, z);
        Point b = project(0.16f, 0.02f, z - 2.6f);
        if (a.ok && b.ok)
            stroke(a.x, a.y, b.x, b.y, 0x8d93a8);
    }
    float block = 18.0f;
    float blockPhase = focusZ - block * (int)(focusZ / block);
    if (blockPhase < 0.0f)
        blockPhase += block;
    for (int i = 0; i < 7; i++)
    {
        float z = focusZ - blockPhase - i * block;
        float tall = 3.4f + (i % 3) * 1.3f;
        for (int side = -1; side <= 1; side += 2)
        {
            float bx = side * (half + 0.15f);
            Point g0 = project(bx, 0.0f, z);
            Point g1 = project(bx, 0.0f, z - 10.0f);
            Point t0 = project(bx, tall, z);
            Point t1 = project(bx, tall, z - 10.0f);
            if (!g0.ok || !t0.ok || !t1.ok)
                continue;
            quad(g0.x, g0.y, g1.x, g1.y, t1.x, t1.y, t0.x, t0.y, side < 0 ? 0x121018 : 0x1a1224);
        }
    }
    for (const DemoRamp& ramp : frame.ramps)
    {
        Point heel = project(ramp.x, 0.0f, ramp.z);
        Point lip = project(ramp.x, ramp.height, ramp.z - ramp.length);
        if (!heel.ok || !lip.ok)
            continue;
        int spread = (int)(16.0f * heel.scale);
        if (spread < 4)
            spread = 4;
        quad(heel.x - spread, heel.y, heel.x + spread, heel.y, lip.x + spread / 2, lip.y, lip.x - spread / 2,
             lip.y, 0x31406e);
    }
    for (const DemoSeg& seg : frame.segs)
    {
        Point a = project(seg.x0, seg.y0, seg.z0);
        Point b = project(seg.x1, seg.y1, seg.z1);
        if (!a.ok || !b.ok)
            continue;
        if (seg.pole)
        {
            Point p0 = project(seg.x0, 0.0f, seg.z0);
            Point p1 = project(seg.x1, 0.0f, seg.z1);
            stroke(p0.x, p0.y, a.x, a.y, 0x8a93a6);
            stroke(p1.x, p1.y, b.x, b.y, 0x8a93a6);
            stroke(a.x, a.y, b.x, b.y, 0xb7ecff);
        }
        else
        {
            stroke(a.x, a.y, b.x, b.y, 0xf4f4fb);
        }
    }
    for (const DemoWall& wall : frame.walls)
    {
        Point base = project(wall.x, 0.0f, wall.z);
        Point top = project(wall.x, 2.8f, wall.z);
        if (!base.ok || !top.ok)
            continue;
        int w = (int)(20.0f * base.scale);
        if (w < 6)
            w = 6;
        fill(base.x - w / 2, top.y, w, base.y - top.y, 0x4a2038);
        fill(base.x - w / 2 + 2, top.y + 3, w - 4, (int)(7.0f * base.scale) + 2, 0xff4d8d);
    }
    Point feet = project(frame.x, frame.y, frame.z);
    Point shadow = project(frame.x, 0.0f, frame.z);
    if (feet.ok)
    {
        float s = feet.scale;
        int shadowW = (int)(26.0f * s);
        if (shadowW < 8)
            shadowW = 8;
        fill(shadow.x - shadowW / 2, shadow.y - 2, shadowW, 3, 0x07080c);
        int body = (int)(3.0f * s);
        if (body < 2)
            body = 2;
        int span = (int)(52.0f * s);
        if (span < 20)
            span = 20;
        int top = feet.y - span;
        fill(feet.x - body, top + span / 5, body * 2, span / 2, 0x14181c);
        stroke(feet.x - body, top + span / 5, feet.x - body, top + span / 5 + span / 2, 0x3dff9a);
        int head = body + 3;
        fill(feet.x - head / 2, top, head, head, 0xf0d2b4);
        fill(feet.x - 1, top + span / 2, 2, span / 2, 0xdfffea);
        if (frame.blades)
        {
            fill(feet.x - body - 4, feet.y - 2, body + 3, 2, 0xd5dbeb);
            fill(feet.x + 2, feet.y - 2, body + 3, 2, 0xd5dbeb);
        }
        else
        {
            int board = (int)(30.0f * s);
            if (board < 10)
                board = 10;
            int flip = frame.switchStance ? -4 : 4;
            fill(feet.x - board / 2 + flip, feet.y - 3, board, 2, 0xf7f7fb);
            fill(feet.x - board / 2 + flip, feet.y - 4, board, 1, 0x3dff9a);
        }
    }
    text(24, 36, mission);
    text(24, 58, objective);
    int textY = 80;
    for (const std::string& line : Lines(hud))
    {
        if (textY > height - 84)
            break; // keep HUD clear of the gear/controls footer
        text(24, textY, line);
        textY += 18;
    }
    std::string gear = frame.blades         ? "ROLLERBLADES"
                       : frame.switchStance ? "SWITCH STANCE"
                                            : "REGULAR STANCE";
    text(24, height - 64, gear);
    text(24, height - 36, "WASD move   Space jump   G grind   Q stance   R blades   F spray   Esc quit");
#if defined(CYBERSKATE_HEADLESS)
    ++g_headlessFramesDrawn;
#elif defined(_WIN32)
    ReleaseDC(hwnd, dc);
#else
    XFlush(screen);
#endif
}
} // namespace CyberSkate
