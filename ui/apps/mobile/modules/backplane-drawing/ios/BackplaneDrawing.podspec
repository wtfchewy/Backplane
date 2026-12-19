Pod::Spec.new do |s|
  s.name           = 'BackplaneDrawing'
  s.version        = '1.0.0'
  s.summary        = 'Board, schematic and 3D model drawing for Backplane.'
  s.description    = 'Draws the plots and models a Backplane hub sends, with Metal.'
  s.author         = 'Backplane'
  s.homepage       = 'https://github.com/BackplaneWorks/Backplane'
  s.platforms      = {
    :ios => '18.0'
  }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = '**/*.swift'
end
