
#pragma once   #include <string>     namespace CyberSkate {     class Window {   public:         Window();         bool Create(         int width,         int height,         std::string title     );         void Close();         bool ShouldClose();       private:         bool opened;         int width;         int height;     };     }  
