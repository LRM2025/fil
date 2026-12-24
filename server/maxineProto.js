/* NVIDIA Maxine Eye Contact's gRPC service (its NIM clients' eyecontact.proto
   and service_info.proto, MIT licensed, github.com/NVIDIA-Maxine/nim-clients),
   as protobuf.js JSON, so nothing reads .proto files. Made
   with protobufjs Root.toJSON(); regenerate it if NVIDIA's proto changes. */
export const EYE_CONTACT_PROTO = {
  nested: {
    nvidia: {
      nested: {
        maxine: {
          nested: {
            eyecontact: {
              nested: {
                v1: {
                  nested: {
                    MaxineEyeContactService: {
                      methods: {
                        RedirectGaze: {
                          requestType: 'RedirectGazeRequest',
                          requestStream: true,
                          responseType: 'RedirectGazeResponse',
                          responseStream: true,
                        },
                      },
                    },
                    LossyEncoding: {
                      oneofs: {
                        _bitrate: { oneof: ['bitrate'] },
                        _idr_interval: { oneof: ['idr_interval'] },
                      },
                      fields: {
                        bitrate: {
                          type: 'uint32',
                          id: 1,
                          options: { proto3_optional: true },
                        },
                        idr_interval: {
                          type: 'uint32',
                          id: 2,
                          options: { proto3_optional: true },
                        },
                      },
                    },
                    CustomEncodingParams: {
                      fields: {
                        custom: {
                          keyType: 'string',
                          type: 'google.protobuf.Any',
                          id: 1,
                        },
                      },
                    },
                    OutputVideoEncoding: {
                      oneofs: {
                        encoding_type: {
                          oneof: ['lossless', 'lossy', 'custom_encoding'],
                        },
                      },
                      fields: {
                        lossless: { type: 'bool', id: 1 },
                        lossy: { type: 'LossyEncoding', id: 2 },
                        custom_encoding: {
                          type: 'CustomEncodingParams',
                          id: 3,
                        },
                      },
                    },
                    RedirectGazeConfig: {
                      oneofs: {
                        _temporal: { oneof: ['temporal'] },
                        _detect_closure: { oneof: ['detect_closure'] },
                        _eye_size_sensitivity: {
                          oneof: ['eye_size_sensitivity'],
                        },
                        _enable_lookaway: { oneof: ['enable_lookaway'] },
                        _lookaway_max_offset: {
                          oneof: ['lookaway_max_offset'],
                        },
                        _lookaway_interval_min: {
                          oneof: ['lookaway_interval_min'],
                        },
                        _lookaway_interval_range: {
                          oneof: ['lookaway_interval_range'],
                        },
                        _gaze_pitch_threshold_low: {
                          oneof: ['gaze_pitch_threshold_low'],
                        },
                        _gaze_pitch_threshold_high: {
                          oneof: ['gaze_pitch_threshold_high'],
                        },
                        _gaze_yaw_threshold_low: {
                          oneof: ['gaze_yaw_threshold_low'],
                        },
                        _gaze_yaw_threshold_high: {
                          oneof: ['gaze_yaw_threshold_high'],
                        },
                        _head_pitch_threshold_low: {
                          oneof: ['head_pitch_threshold_low'],
                        },
                        _head_pitch_threshold_high: {
                          oneof: ['head_pitch_threshold_high'],
                        },
                        _head_yaw_threshold_low: {
                          oneof: ['head_yaw_threshold_low'],
                        },
                        _head_yaw_threshold_high: {
                          oneof: ['head_yaw_threshold_high'],
                        },
                        _output_video_encoding: {
                          oneof: ['output_video_encoding'],
                        },
                        _enable_multi_person: {
                          oneof: ['enable_multi_person'],
                        },
                      },
                      fields: {
                        temporal: {
                          type: 'uint32',
                          id: 1,
                          options: { proto3_optional: true },
                        },
                        detect_closure: {
                          type: 'uint32',
                          id: 2,
                          options: { proto3_optional: true },
                        },
                        eye_size_sensitivity: {
                          type: 'uint32',
                          id: 3,
                          options: { proto3_optional: true },
                        },
                        enable_lookaway: {
                          type: 'uint32',
                          id: 4,
                          options: { proto3_optional: true },
                        },
                        lookaway_max_offset: {
                          type: 'uint32',
                          id: 5,
                          options: { proto3_optional: true },
                        },
                        lookaway_interval_min: {
                          type: 'uint32',
                          id: 6,
                          options: { proto3_optional: true },
                        },
                        lookaway_interval_range: {
                          type: 'uint32',
                          id: 7,
                          options: { proto3_optional: true },
                        },
                        gaze_pitch_threshold_low: {
                          type: 'float',
                          id: 8,
                          options: { proto3_optional: true },
                        },
                        gaze_pitch_threshold_high: {
                          type: 'float',
                          id: 9,
                          options: { proto3_optional: true },
                        },
                        gaze_yaw_threshold_low: {
                          type: 'float',
                          id: 10,
                          options: { proto3_optional: true },
                        },
                        gaze_yaw_threshold_high: {
                          type: 'float',
                          id: 11,
                          options: { proto3_optional: true },
                        },
                        head_pitch_threshold_low: {
                          type: 'float',
                          id: 12,
                          options: { proto3_optional: true },
                        },
                        head_pitch_threshold_high: {
                          type: 'float',
                          id: 13,
                          options: { proto3_optional: true },
                        },
                        head_yaw_threshold_low: {
                          type: 'float',
                          id: 14,
                          options: { proto3_optional: true },
                        },
                        head_yaw_threshold_high: {
                          type: 'float',
                          id: 15,
                          options: { proto3_optional: true },
                        },
                        output_video_encoding: {
                          type: 'OutputVideoEncoding',
                          id: 16,
                          options: { proto3_optional: true },
                        },
                        enable_multi_person: {
                          type: 'uint32',
                          id: 17,
                          options: { proto3_optional: true },
                        },
                      },
                    },
                    RedirectGazeRequest: {
                      oneofs: {
                        stream_input: { oneof: ['config', 'video_file_data'] },
                      },
                      fields: {
                        config: { type: 'RedirectGazeConfig', id: 1 },
                        video_file_data: { type: 'bytes', id: 2 },
                      },
                    },
                    RedirectGazeResponse: {
                      oneofs: {
                        stream_output: {
                          oneof: [
                            'config',
                            'video_file_data',
                            'keepalive',
                            'service_info',
                          ],
                        },
                      },
                      fields: {
                        config: { type: 'RedirectGazeConfig', id: 1 },
                        video_file_data: { type: 'bytes', id: 2 },
                        keepalive: { type: 'google.protobuf.Empty', id: 3 },
                        service_info: {
                          type: 'nvidia.ai4m.common.v1.ServiceInfo',
                          id: 4,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        ai4m: {
          nested: {
            common: {
              nested: {
                v1: {
                  nested: {
                    ServiceInfo: {
                      fields: {
                        feature_version: { type: 'string', id: 1 },
                        feature_name: { type: 'string', id: 2 },
                        model_info: { type: 'string', id: 3 },
                        server_request_id: { type: 'string', id: 4 },
                        client_session_id: { type: 'string', id: 5 },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    google: {
      nested: {
        protobuf: {
          nested: {
            Any: {
              fields: {
                type_url: { type: 'string', id: 1 },
                value: { type: 'bytes', id: 2 },
              },
            },
            Empty: { fields: {} },
          },
        },
      },
    },
  },
};
