
#pragma once     namespace CyberSkate {     class CameraProjection {   public:         CameraProjection();         void SetPerspective(         float fieldOfView,         float aspectRatio     );     private:         float fov;         float aspect;     };     }  
