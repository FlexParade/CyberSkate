
#pragma once   #include "ModelMesh.h"   #include <string>     namespace CyberSkate {   class ModelLoader {   public:       bool LoadModel(         const std::string& path     );         const ModelMesh& GetModel() const;       private:       ModelMesh model;   };   }  
