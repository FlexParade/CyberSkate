#include "Engine/Core/Application.h"
#include <string>

int main(int argc, char** argv)
{
    bool check = false;
    for (int i = 1; i < argc; i++)
    {
        if (std::string(argv[i]) == "--check")
            check = true;
    }
    CyberSkate::Application app;
    app.SetCheckMode(check);
    if (!app.Initialize())
    {
        if (check)
            return app.Report();
        return -1;
    }
    app.Run();
    app.Shutdown();
    if (check)
        return app.Report();
    return 0;
}
